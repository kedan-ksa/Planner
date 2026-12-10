import { Prisma, Role, TaskProgressSource, TaskTeamRole, WorkStatus } from "@prisma/client";
import Link from "next/link";
import { CheckCircle2, Clock3, ListChecks, UserRound } from "lucide-react";
import { DashboardShell } from "@/components/dashboard-shell";
import { OwnerSelect } from "@/components/owner-select";
import { requirePage } from "@/lib/authz";
import { db } from "@/lib/db";
import { visibleDepartmentIds } from "@/lib/department-scope";
import { addTaskTeamMember, assignTask, removeTaskTeamMember, saveLocalTask, updateTaskProgress, usePlannerProgress } from "./actions";

export const dynamic = "force-dynamic";

const statusNames: Record<WorkStatus, string> = {
  NOT_STARTED: "لم تبدأ", IN_PROGRESS: "جاري العمل", ON_TRACK: "على المسار",
  NEEDS_ATTENTION: "تحتاج انتباه", OVERDUE: "متأخرة", BLOCKED: "متعثرة",
  COMPLETED: "مكتملة", PAUSED: "متوقفة",
};

type TeamMemberOption = { id: string; name: string | null; departmentId: string | null; department: { name: string } | null };
type AssignedTeamMember = { userId: string; role: TaskTeamRole; user: { name: string | null; department: { name: string } | null } };

function TaskTeamEditor({ taskId, teamMembers, members, editable }: { taskId: string; teamMembers: AssignedTeamMember[]; members: TeamMemberOption[]; editable: boolean }) {
  const available = members.filter((member) => !teamMembers.some((assigned) => assigned.userId === member.id));
  return <details className="mt-4 rounded-xl border p-4">
    <summary className="cursor-pointer font-bold text-teal-800">فريق العمل ({teamMembers.length})</summary>
    <p className="mt-2 text-xs text-slate-500">يمكن إضافة أعضاء من إدارات مختلفة. المساهم يحدّث المهمة، والمراجع يطلع عليها.</p>
    <div className="mt-3 flex flex-wrap gap-2">{teamMembers.map((member) => <div key={member.userId} className="flex items-center gap-2 rounded-full bg-slate-100 px-3 py-2 text-xs"><span>{member.user.name ?? "مستخدم"} · {member.user.department?.name ?? "دون إدارة"} · {member.role === TaskTeamRole.CONTRIBUTOR ? "مساهم" : "مراجع"}</span>{editable && <form action={removeTaskTeamMember}><input type="hidden" name="taskId" value={taskId}/><input type="hidden" name="memberId" value={member.userId}/><button aria-label={`إزالة ${member.user.name ?? "المستخدم"} من الفريق`} className="font-bold text-red-700">×</button></form>}</div>)}</div>
    {editable && available.length > 0 && <form action={addTaskTeamMember} className="mt-3 flex flex-wrap gap-2"><input type="hidden" name="taskId" value={taskId}/><select name="memberId" required defaultValue="" className="min-w-52 rounded-lg border p-2 text-sm"><option value="">اختر عضو الفريق</option>{available.map((member) => <option key={member.id} value={member.id}>{member.name ?? "مستخدم"} · {member.department?.name ?? "دون إدارة"}</option>)}</select><select name="role" defaultValue={TaskTeamRole.CONTRIBUTOR} className="rounded-lg border p-2 text-sm"><option value={TaskTeamRole.CONTRIBUTOR}>مساهم</option><option value={TaskTeamRole.REVIEWER}>مراجع</option></select><button className="rounded-lg bg-teal-700 px-4 py-2 text-sm text-white">إضافة للفريق</button></form>}
  </details>;
}

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const params = await searchParams;
  const requestedPage = Number(params.page ?? 1);
  const validPage = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const user = await requirePage("tasks");
  const personalOnly = user.role === Role.DEPARTMENT_MEMBER || user.role === Role.VIEWER;
  const visible = await visibleDepartmentIds(user.role, user.organizationId, user.departmentId);
  const initiatives = await db.initiative.findMany({
    where: { department: { organizationId: user.organizationId! } },
    select: { id: true, title: true, departmentId: true },
  });
  const account = await db.account.findFirst({ where: { userId: user.id, provider: "microsoft-entra-id" }, select: { providerAccountId: true } });
  const assignedExternal = account && visible !== null ? await db.externalEntity.findMany({
    where: { provider: "MICROSOFT_PLANNER", entityType: "TASK", payload: { path: ["assignments", account.providerAccountId], not: Prisma.AnyNull } },
    select: { externalId: true, payload: true },
  }) : [];
  const assignedIds = assignedExternal.filter((entry) => {
    const payload = entry.payload as { assignments?: Record<string, unknown> } | null;
    return account && payload?.assignments && Object.hasOwn(payload.assignments, account.providerAccountId);
  }).map((entry) => entry.externalId);
  const personalAccess: Prisma.TaskWhereInput[] = [{ assigneeId: user.id }, { assignments: { some: { userId: user.id } } }, { teamMembers: { some: { userId: user.id } } }, { externalId: { in: assignedIds } }];
  const taskWhere: Prisma.TaskWhereInput = { initiativeId: { in: initiatives.map((item) => item.id) }, ...(visible === null ? {} : { OR: personalOnly ? personalAccess : [{ initiative: { departmentId: { in: visible } } }, ...personalAccess] }) };
  const total = await db.task.count({ where: taskWhere });
  const page = Math.min(validPage, Math.max(1, Math.ceil(total / 50)));
  const tasks = await db.task.findMany({
    where: taskWhere,
    include: { assignments: true, teamMembers: { include: { user: { select: { name: true, department: { select: { name: true } } } } } } },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    skip: (page - 1) * 50,
    take: 50,
  });
  const externalIds = tasks.flatMap((task) => task.externalId ? [task.externalId] : []);
  const [externalTasks, members, recentUpdates, pending] = await Promise.all([
    externalIds.length ? db.externalEntity.findMany({ where: { provider: "MICROSOFT_PLANNER", entityType: "TASK", externalId: { in: externalIds } } }) : [],
    db.user.findMany({
      where: { organizationId: user.organizationId, active: true, departmentId: { not: null } },
      select: { id: true, name: true, departmentId: true, department: { select: { name: true } } }, orderBy: { name: "asc" },
    }),
    db.taskUpdate.findMany({ where: { taskId: { in: tasks.map((task) => task.id) } }, orderBy: { createdAt: "desc" }, take: 80 }),
    db.pendingUserAccess.findMany({ where: { organizationId: user.organizationId!, active: true, appliedAt: null, ...(visible === null ? {} : { departmentId: { in: visible } }) }, select: { email: true, displayName: true, departmentId: true } }),
  ]);
  const initiativeById = new Map(initiatives.map((item) => [item.id, item]));
  const memberNames = new Map(members.map((member) => [member.id, member.name]));
  const pendingNames = new Map(pending.map((person) => [person.email, person.displayName || person.email]));
  const payloadByExternalId = new Map(externalTasks.map((item) => [item.externalId, item.payload]));
  const updateAuthorIds = [...new Set(recentUpdates.map((update) => update.updatedById))];
  const updateAuthors = updateAuthorIds.length ? await db.user.findMany({ where: { id: { in: updateAuthorIds } }, select: { id: true, name: true } }) : [];
  const authorNames = new Map(updateAuthors.map((author) => [author.id, author.name]));
  const updatesByTask = new Map<string, typeof recentUpdates>();
  for (const update of recentUpdates) updatesByTask.set(update.taskId, [...(updatesByTask.get(update.taskId) ?? []), update]);

  const visibleTasks = tasks.filter((task) => {
    if (user.role !== Role.DEPARTMENT_MEMBER && user.role !== Role.VIEWER) return true;
    if (task.assigneeId === user.id || task.assignments.some((assignment) => assignment.userId === user.id) || task.teamMembers.some((member) => member.userId === user.id)) return true;
    const payload = task.externalId ? payloadByExternalId.get(task.externalId) : undefined;
    const raw = payload && typeof payload === "object" && !Array.isArray(payload) ? payload as Record<string, unknown> : {};
    const assignments = raw.assignments && typeof raw.assignments === "object" && !Array.isArray(raw.assignments) ? Object.keys(raw.assignments as Record<string, unknown>) : [];
    return Boolean(account && assignments.includes(account.providerAccountId));
  });

  return <DashboardShell><div className="p-5 lg:p-8">
    <nav aria-label="صفحات المهام" className="mb-4 flex items-center gap-4 text-sm">
      <span>{total} مهمة · الصفحة {page}</span>
      {page > 1 && <Link href={`/tasks?page=${page - 1}`}>السابق</Link>}
      {page * 50 < total && <Link href={`/tasks?page=${page + 1}`}>التالي</Link>}
    </nav>
    <div className="flex items-center gap-3"><span className="rounded-xl bg-teal-50 p-3 text-teal-700"><ListChecks/></span><div><h1 className="text-2xl font-bold">المهام وفرق العمل</h1><p className="text-sm text-slate-500">المهام المعتمدة من Planner والمهام المحلية ضمن خطة الشركة. يمكن مشاركة فريق من أكثر من إدارة.</p></div></div>
    {(user.role === Role.SUPER_ADMIN || user.role === Role.DEPARTMENT_MANAGER) && <details className="card mt-5 p-5"><summary className="cursor-pointer font-bold text-teal-800">إضافة مهمة محلية</summary><form action={saveLocalTask} className="mt-4 grid gap-3 md:grid-cols-2"><select name="initiativeId" required defaultValue="" className="rounded-lg border p-3"><option value="">اختر المبادرة</option>{initiatives.filter((item) => visible === null || visible.includes(item.departmentId)).map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select><input name="title" required minLength={3} maxLength={240} placeholder="عنوان المهمة" className="rounded-lg border p-3"/><input name="dueDate" type="date" aria-label="موعد المهمة" className="rounded-lg border p-3"/><textarea name="description" maxLength={4000} placeholder="وصف المهمة" className="rounded-lg border p-3 md:col-span-2"/><button className="rounded-lg bg-teal-700 p-3 font-bold text-white md:col-span-2">إنشاء المهمة</button></form></details>}
    <div className="mt-6 grid gap-3 sm:grid-cols-3"><div className="card p-4"><p className="text-xs text-slate-500">المهام الظاهرة</p><b className="text-2xl">{visibleTasks.length}</b></div><div className="card p-4"><p className="text-xs text-slate-500">مكتملة</p><b className="text-2xl text-emerald-700">{visibleTasks.filter((task)=>task.status===WorkStatus.COMPLETED).length}</b></div><div className="card p-4"><p className="text-xs text-slate-500">تحتاج متابعة</p><b className="text-2xl text-amber-700">{visibleTasks.filter((task)=>task.status===WorkStatus.OVERDUE||task.status===WorkStatus.BLOCKED||task.status===WorkStatus.NEEDS_ATTENTION).length}</b></div></div>
    <div className="mt-5 space-y-4">{visibleTasks.map((task)=>{const initiative=initiativeById.get(task.initiativeId);const managesDepartment = user.role === Role.SUPER_ADMIN || (user.role === Role.DEPARTMENT_MANAGER && Boolean(initiative && visible?.includes(initiative.departmentId)));const assigned = task.assigneeId === user.id || task.assignments.some((assignment) => assignment.userId === user.id) || task.teamMembers.some((member) => member.userId === user.id && member.role === TaskTeamRole.CONTRIBUTOR) || assignedIds.includes(task.externalId ?? "");const canEdit = user.role !== Role.VIEWER && user.role !== Role.EXECUTIVE && (managesDepartment || assigned);const history=updatesByTask.get(task.id)??[];return <article key={task.id} className="card p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-bold">{task.title}</h2><p className="mt-1 text-sm text-slate-500">{initiative?.title} · {task.externalId ? "من Microsoft Planner" : "مهمة داخل المنصة"}</p></div><span className="badge bg-blue-50 text-blue-700">{statusNames[task.status]}</span></div><div className="mt-4 grid gap-3 text-sm sm:grid-cols-3"><div className="flex items-center gap-2"><UserRound size={16}/>{task.assigneeId?memberNames.get(task.assigneeId)??"مستخدم":task.pendingAssigneeEmail?`${pendingNames.get(task.pendingAssigneeEmail)??task.pendingAssigneeEmail} (بانتظار الدخول)`:"غير مسند داخليًا"}</div><div className="flex items-center gap-2"><Clock3 size={16}/>{task.dueDate?.toLocaleDateString("ar-SA")??"بلا موعد"}</div><div className="flex items-center gap-2"><CheckCircle2 size={16}/>{task.percentComplete}% إنجاز {task.externalId && <span className="text-xs text-slate-500">({task.progressSource === TaskProgressSource.LOCAL ? "تحديث المنصة" : "Planner"})</span>}</div></div><div className="mt-3 h-2 rounded-full bg-slate-100"><div className="h-full rounded-full bg-teal-600" style={{width:`${task.percentComplete}%`}}/></div>
      {managesDepartment&&<form action={assignTask} className="mt-4 flex flex-wrap gap-2"><input type="hidden" name="taskId" value={task.id}/><OwnerSelect name="assigneeId" label="مسؤول المهمة" users={members.filter((member)=>!initiative||member.departmentId===initiative.departmentId)} pending={pending.filter((person)=>!initiative||person.departmentId===initiative.departmentId)} ownerId={task.assigneeId} pendingEmail={task.pendingAssigneeEmail}/><button className="rounded-lg border px-4 py-2 text-sm font-medium">حفظ المسؤول</button></form>}
      {canEdit&&<details className="mt-4 rounded-xl border p-4"><summary className="cursor-pointer font-bold text-teal-800">إضافة تحديث على المهمة</summary>{task.externalId&&<p className="mt-2 text-sm text-amber-800">التحديث محفوظ في المنصة ويبقى ظاهرًا بعد المزامنة. بيانات المهمة الأساسية تأتي من Planner.</p>}<form action={updateTaskProgress} className="mt-4 grid gap-3 md:grid-cols-2"><input type="hidden" name="taskId" value={task.id}/><label className="text-sm">نسبة الإنجاز<input name="progress" type="number" min="0" max="100" defaultValue={task.percentComplete} required className="mt-1 w-full rounded-lg border p-2"/></label><label className="text-sm">الحالة<select name="status" defaultValue={task.status} className="mt-1 w-full rounded-lg border p-2">{Object.values(WorkStatus).map((status)=><option key={status} value={status}>{statusNames[status]}</option>)}</select></label><textarea name="note" required minLength={3} placeholder="ما الذي تم إنجازه؟" className="rounded-lg border p-3 md:col-span-2"/><textarea name="challenges" placeholder="التحديات أو العوائق" className="rounded-lg border p-3"/><textarea name="nextSteps" placeholder="الخطوات القادمة" className="rounded-lg border p-3"/><input name="evidenceUrl" type="url" placeholder="رابط الدليل أو الملف (اختياري)" className="rounded-lg border p-3 md:col-span-2"/><button className="rounded-lg bg-teal-700 px-5 py-3 font-bold text-white md:col-span-2">حفظ التحديث</button></form></details>}
      <TaskTeamEditor taskId={task.id} teamMembers={task.teamMembers} members={members} editable={managesDepartment}/>{task.externalId&&task.progressSource===TaskProgressSource.LOCAL&&canEdit&&<form action={usePlannerProgress} className="mt-3"><input type="hidden" name="taskId" value={task.id}/><button className="text-sm text-teal-700 underline">اعتماد آخر نسبة مستوردة من Planner</button></form>}{managesDepartment&&!task.externalId&&<details className="mt-3 rounded-xl border p-4"><summary className="cursor-pointer font-bold">تعديل بيانات المهمة</summary><form action={saveLocalTask} className="mt-3 grid gap-2 md:grid-cols-2"><input type="hidden" name="taskId" value={task.id}/><input name="title" required minLength={3} maxLength={240} defaultValue={task.title} className="rounded-lg border p-2"/><input name="dueDate" type="date" defaultValue={task.dueDate?.toISOString().slice(0,10)} className="rounded-lg border p-2"/><textarea name="description" maxLength={4000} defaultValue={task.description??""} className="rounded-lg border p-2 md:col-span-2"/><button className="rounded-lg bg-teal-700 p-2 text-white md:col-span-2">حفظ بيانات المهمة</button></form></details>}{history.length>0&&<details className="mt-3 rounded-xl bg-slate-50 p-4"><summary className="cursor-pointer text-sm font-bold">سجل التحديثات ({history.length})</summary><div className="mt-3 space-y-3">{history.map((update)=><div key={update.id} className="border-r-2 border-teal-500 pr-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><b>{authorNames.get(update.updatedById)??"مستخدم"}: {update.previousProgress}% ← {update.currentProgress}%</b><span className="text-xs text-slate-400">{update.createdAt.toLocaleString("ar-SA")}</span></div><p className="mt-1 text-slate-600">{update.note}</p>{update.challenges&&<p className="mt-1 text-amber-700">التحدي: {update.challenges}</p>}</div>)}</div></details>}
    </article>})}{visibleTasks.length===0&&<div className="card p-12 text-center text-slate-500">لا توجد مهام مسندة ضمن نطاقك حاليًا.</div>}</div>
  </div></DashboardShell>;
}
