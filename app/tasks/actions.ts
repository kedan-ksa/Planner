"use server";

import { Role, TaskProgressSource, TaskTeamRole, WorkStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { withDatabaseRetry } from "@/lib/database-retry";
import { requireUser } from "@/lib/authz";
import { canUpdateTask } from "@/lib/task-access";
import { taskProgressStatus } from "@/lib/task-progress";
import { recalculateObjectiveProgress } from "@/lib/strategy-progress";
import { visibleDepartmentIds } from "@/lib/department-scope";

const updateSchema = z.object({
  taskId: z.string().min(1).max(128),
  progress: z.coerce.number().int().min(0).max(100),
  status: z.nativeEnum(WorkStatus),
  note: z.string().trim().min(3).max(4000),
  challenges: z.string().trim().max(4000).optional(),
  nextSteps: z.string().trim().max(4000).optional(),
  evidenceUrl: z.string().trim().url().or(z.literal("")).optional(),
});

export async function updateTaskProgress(formData: FormData) {
  const user = await requireUser();
  const data = updateSchema.parse(Object.fromEntries(formData));
  if (!(await canUpdateTask(user, data.taskId))) throw new Error("FORBIDDEN");
  const status = taskProgressStatus(data.progress, data.status);
  const selected = await db.task.findUniqueOrThrow({ where: { id: data.taskId }, select: { initiativeId: true, initiative: { select: { objectiveId: true } } } });
  await withDatabaseRetry(() => db.$transaction(async (tx) => {
    // Serialize sibling updates so the initiative aggregate and audit history agree.
    await tx.$queryRaw`SELECT "id" FROM "Initiative" WHERE "id" = ${selected.initiativeId} FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "Task" WHERE "id" = ${data.taskId} FOR UPDATE`;
    const task = await tx.task.findUniqueOrThrow({ where: { id: data.taskId } });
    await tx.task.update({ where: { id: task.id }, data: { percentComplete: data.progress, status, progressSource: TaskProgressSource.LOCAL } });
    await tx.taskUpdate.create({ data: {
      taskId: task.id,
      updatedById: user.id,
      previousProgress: task.percentComplete,
      currentProgress: data.progress,
      previousStatus: task.status,
      currentStatus: status,
      note: data.note,
      challenges: data.challenges || null,
      nextSteps: data.nextSteps || null,
      evidenceUrl: data.evidenceUrl || null,
    } });
    await tx.auditLog.create({ data: {
      userId: user.id,
      action: "TASK_PROGRESS_UPDATED",
      entityType: "Task",
      entityId: task.id,
      oldValue: { progress: task.percentComplete, status: task.status },
      newValue: { progress: data.progress, status },
    } });
    const aggregate = await tx.task.aggregate({ where: { initiativeId: task.initiativeId }, _avg: { percentComplete: true } });
    await tx.initiative.update({ where: { id: task.initiativeId }, data: { progress: aggregate._avg.percentComplete ?? 0 } });
    await recalculateObjectiveProgress(tx, selected.initiative.objectiveId);
  }, { timeout: 20000 }));
  revalidatePath("/tasks");
  revalidatePath("/initiatives");
}

async function requireTaskTeamManager(user: Awaited<ReturnType<typeof requireUser>>, taskId: string) {
  if (user.role !== Role.SUPER_ADMIN && user.role !== Role.DEPARTMENT_MANAGER) throw new Error("FORBIDDEN");
  const task = await db.task.findFirst({
    where: { id: taskId, initiative: { department: { organizationId: user.organizationId! } } },
    select: { id: true, initiativeId: true, initiative: { select: { departmentId: true } } },
  });
  if (!task) throw new Error("TASK_NOT_FOUND");
  if (user.role === Role.DEPARTMENT_MANAGER) {
    const visible = await visibleDepartmentIds(user.role, user.organizationId, user.departmentId);
    if (!visible?.includes(task.initiative.departmentId)) throw new Error("FORBIDDEN");
  }
  return task;
}

const teamSchema = z.object({ taskId: z.string().cuid(), memberId: z.string().cuid(), role: z.nativeEnum(TaskTeamRole) });

export async function addTaskTeamMember(formData: FormData) {
  const user = await requireUser();
  const data = teamSchema.parse(Object.fromEntries(formData));
  await requireTaskTeamManager(user, data.taskId);
  const member = await db.user.findFirst({ where: { id: data.memberId, organizationId: user.organizationId, active: true, departmentId: { not: null } }, select: { id: true, departmentId: true } });
  if (!member) throw new Error("MEMBER_NOT_FOUND");
  await db.$transaction(async (tx) => {
    await tx.taskTeamMember.upsert({ where: { taskId_userId: { taskId: data.taskId, userId: member.id } }, create: { taskId: data.taskId, userId: member.id, role: data.role }, update: { role: data.role } });
    await tx.auditLog.create({ data: { userId: user.id, action: "TASK_TEAM_MEMBER_SAVED", entityType: "Task", entityId: data.taskId, newValue: { memberId: member.id, departmentId: member.departmentId, role: data.role } } });
  });
  revalidatePath("/tasks");
}

export async function removeTaskTeamMember(formData: FormData) {
  const user = await requireUser();
  const taskId = z.string().cuid().parse(formData.get("taskId"));
  const memberId = z.string().cuid().parse(formData.get("memberId"));
  await requireTaskTeamManager(user, taskId);
  await db.$transaction(async (tx) => {
    await tx.taskTeamMember.deleteMany({ where: { taskId, userId: memberId } });
    await tx.auditLog.create({ data: { userId: user.id, action: "TASK_TEAM_MEMBER_REMOVED", entityType: "Task", entityId: taskId, newValue: { memberId } } });
  });
  revalidatePath("/tasks");
}

export async function usePlannerProgress(formData: FormData) {
  const user = await requireUser();
  const taskId = z.string().cuid().parse(formData.get("taskId"));
  if (!(await canUpdateTask(user, taskId))) throw new Error("FORBIDDEN");
  const task = await db.task.findFirstOrThrow({ where: { id: taskId, initiative: { department: { organizationId: user.organizationId! } } }, select: { externalId: true, initiativeId: true, initiative: { select: { objectiveId: true } } } });
  if (!task.externalId) throw new Error("NOT_PLANNER_TASK");
  const external = await db.externalEntity.findUniqueOrThrow({ where: { provider_entityType_externalId: { provider: "MICROSOFT_PLANNER", entityType: "TASK", externalId: task.externalId } }, select: { payload: true } });
  const raw = external.payload && typeof external.payload === "object" && !Array.isArray(external.payload) ? external.payload as Record<string, unknown> : {};
  const progress = z.number().int().min(0).max(100).parse(raw.percentComplete);
  const status = taskProgressStatus(progress, WorkStatus.NOT_STARTED);
  await withDatabaseRetry(() => db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Initiative" WHERE "id" = ${task.initiativeId} FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "Task" WHERE "id" = ${taskId} FOR UPDATE`;
    const previous = await tx.task.findUniqueOrThrow({ where: { id: taskId } });
    await tx.task.update({ where: { id: taskId }, data: { percentComplete: progress, status, progressSource: TaskProgressSource.PLANNER } });
    await tx.auditLog.create({ data: { userId: user.id, action: "TASK_PLANNER_PROGRESS_RESTORED", entityType: "Task", entityId: taskId, oldValue: { progress: previous.percentComplete, status: previous.status }, newValue: { progress, status } } });
    const aggregate = await tx.task.aggregate({ where: { initiativeId: task.initiativeId }, _avg: { percentComplete: true } });
    await tx.initiative.update({ where: { id: task.initiativeId }, data: { progress: aggregate._avg.percentComplete ?? 0 } });
    await recalculateObjectiveProgress(tx, task.initiative.objectiveId);
  }, { timeout: 20000 }));
  revalidatePath("/tasks");
  revalidatePath("/initiatives");
}

const taskDetailsSchema = z.object({
  taskId: z.string().cuid().optional(),
  initiativeId: z.string().cuid().optional(),
  title: z.string().trim().min(3).max(240),
  description: z.string().trim().max(4000).optional(),
  dueDate: z.iso.date().or(z.literal("")),
});

export async function saveLocalTask(formData: FormData) {
  const user = await requireUser();
  if (user.role !== Role.SUPER_ADMIN && user.role !== Role.DEPARTMENT_MANAGER) throw new Error("FORBIDDEN");
  const data = taskDetailsSchema.parse(Object.fromEntries(formData));
  const initiativeId = data.taskId
    ? (await requireTaskTeamManager(user, data.taskId)).initiativeId
    : z.string().cuid().parse(data.initiativeId);
  const initiative = await db.initiative.findFirst({ where: { id: initiativeId, department: { organizationId: user.organizationId! } }, select: { id: true, departmentId: true } });
  if (!initiative) throw new Error("INITIATIVE_NOT_FOUND");
  if (user.role === Role.DEPARTMENT_MANAGER) {
    const visible = await visibleDepartmentIds(user.role, user.organizationId, user.departmentId);
    if (!visible?.includes(initiative.departmentId)) throw new Error("FORBIDDEN");
  }
  const fields = { title: data.title, description: data.description || null, dueDate: data.dueDate ? new Date(`${data.dueDate}T12:00:00.000Z`) : null };
  if (data.taskId) {
    const task = await db.task.findUniqueOrThrow({ where: { id: data.taskId }, select: { externalId: true, title: true, description: true, dueDate: true } });
    if (task.externalId) throw new Error("PLANNER_MANAGED_DETAILS");
    await db.$transaction(async (tx) => {
      await tx.task.update({ where: { id: data.taskId }, data: fields });
      await tx.auditLog.create({ data: { userId: user.id, action: "LOCAL_TASK_DETAILS_UPDATED", entityType: "Task", entityId: data.taskId!, oldValue: { title: task.title, description: task.description, dueDate: task.dueDate?.toISOString() }, newValue: { title: fields.title, description: fields.description, dueDate: fields.dueDate?.toISOString() } } });
    });
  } else {
    const task = await db.task.create({ data: { initiativeId, ...fields, progressSource: TaskProgressSource.LOCAL } });
    await db.auditLog.create({ data: { userId: user.id, action: "LOCAL_TASK_CREATED", entityType: "Task", entityId: task.id, newValue: { initiativeId, title: data.title } } });
  }
  revalidatePath("/tasks");
}

const assignSchema = z.object({ taskId: z.string().min(1).max(128), assigneeId: z.string().cuid().or(z.literal("")) });
export async function assignTask(formData: FormData) {
  const user = await requireUser();
  if (user.role !== Role.SUPER_ADMIN && user.role !== Role.DEPARTMENT_MANAGER) throw new Error("FORBIDDEN");
  const data = assignSchema.parse(Object.fromEntries(formData));
  if (!(await canUpdateTask(user, data.taskId))) throw new Error("FORBIDDEN");
  if (data.assigneeId) {
    const assignee = await db.user.findFirstOrThrow({ where: { id: data.assigneeId, organizationId: user.organizationId, active: true } });
    const task = await db.task.findUniqueOrThrow({ where: { id: data.taskId }, select: { initiative: { select: { departmentId: true } } } });
    if (user.role !== Role.SUPER_ADMIN && assignee.departmentId !== task.initiative.departmentId) throw new Error("FORBIDDEN");
  }
  await db.task.update({ where: { id: data.taskId }, data: { assigneeId: data.assigneeId || null } });
  revalidatePath("/tasks");
}
