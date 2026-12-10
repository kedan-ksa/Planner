"use server";

import { Prisma, Role } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { withDatabaseRetry } from "@/lib/database-retry";
import { requireAction } from "@/lib/authz";
import { assertAcyclicParent } from "@/lib/hierarchy";
import { assertUserAccessChange } from "@/lib/user-access";
import { roleRequiresDepartment } from "@/lib/user-access";
import { resolveUserUnit } from "@/lib/organization-units";
import { readEnv } from "@/lib/env";
import { getMicrosoftAccessToken } from "@/services/microsoft-graph/token";
import { MicrosoftGraphClient } from "@/services/microsoft-graph/client";
import { readCorporateDirectory } from "@/services/microsoft-graph/directory";

const entityId = z.string().trim().min(1).max(191);

const pendingAccessSchema = z.object({
  microsoftId: entityId.or(z.literal("")),
  email: z.email().transform((value) => value.trim().toLowerCase()),
  displayName: z.string().trim().max(120).optional(),
  role: z.nativeEnum(Role),
  administrationId: entityId.or(z.literal("")),
  sectionId: entityId.or(z.literal("")),
  active: z.enum(["true", "false"]),
});

export async function savePendingUserAccess(formData: FormData) {
  const actor = await requireAction("manage");
  if (!actor.organizationId || actor.role !== Role.SUPER_ADMIN) throw new Error("FORBIDDEN");
  const data = pendingAccessSchema.parse(Object.fromEntries(formData));
  const domain = readEnv("COMPANY_DOMAIN") ?? "kedan.com.sa";
  if (!data.email.endsWith(`@${domain.toLowerCase()}`)) throw new Error("INVALID_INPUT");
  await withDatabaseRetry(() => db.$transaction(async (tx) => {
    const units = await tx.department.findMany({ where: { organizationId: actor.organizationId! }, select: { id: true, parentId: true, kind: true, status: true } });
    const departmentId = resolveUserUnit(data.administrationId, data.sectionId, units);
    if (roleRequiresDepartment(data.role) && !departmentId) throw new Error("DEPARTMENT_REQUIRED");
    const directory = await tx.externalEntity.findUnique({ where: { provider_entityType_externalId: { provider: "MICROSOFT_ENTRA", entityType: "CORPORATE_DIRECTORY", externalId: actor.organizationId! } } });
    const people = z.object({ people: z.array(z.object({ microsoftId: z.string(), email: z.string() })) }).safeParse(directory?.payload);
    if (data.microsoftId && (!people.success || !people.data.people.some((person) => person.microsoftId === data.microsoftId && person.email.toLowerCase() === data.email))) throw new Error("DIRECTORY_USER_NOT_FOUND");
    const existingUser = await tx.user.findUnique({ where: { email: data.email }, select: { id: true } });
    if (existingUser) throw new Error("USER_ALREADY_REGISTERED");
    const previous = await tx.pendingUserAccess.findUnique({ where: { organizationId_email: { organizationId: actor.organizationId!, email: data.email } } });
    const directoryPerson = people.success ? people.data.people.find((person) => person.email.toLowerCase() === data.email) : null;
    const microsoftId = data.microsoftId || directoryPerson?.microsoftId || previous?.microsoftId || null;
    const displayName = data.displayName || previous?.displayName || null;
    const saved = await tx.pendingUserAccess.upsert({
      where: { organizationId_email: { organizationId: actor.organizationId!, email: data.email } },
      create: { organizationId: actor.organizationId!, microsoftId, displayName, email: data.email, role: data.role, departmentId, active: data.active === "true" },
      update: { role: data.role, departmentId, active: data.active === "true", microsoftId, displayName },
    });
    await tx.auditLog.create({ data: { userId: actor.id, action: "PENDING_USER_ACCESS_SAVED", entityType: "PendingUserAccess", entityId: saved.id,
      oldValue: previous ? { role: previous.role, departmentId: previous.departmentId, active: previous.active } : Prisma.JsonNull,
      newValue: { email: data.email, role: data.role, departmentId, active: data.active === "true" } } });
  }));
  revalidatePath("/users");
}

export async function removePendingUserAccess(formData: FormData) {
  const actor = await requireAction("manage");
  if (!actor.organizationId || actor.role !== Role.SUPER_ADMIN) throw new Error("FORBIDDEN");
  const email = z.email().parse(formData.get("email")).toLowerCase();
  const organizationId = actor.organizationId;
  await withDatabaseRetry(() => db.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Organization" WHERE "id" = ${organizationId} FOR UPDATE`);
    const pending = await tx.pendingUserAccess.findUnique({ where: { organizationId_email: { organizationId, email } } });
    if (!pending || pending.appliedAt) throw new Error("PENDING_OWNER_NOT_FOUND");
    const registered = await tx.user.findUnique({ where: { email }, select: { organizationId: true } });
    if (registered?.organizationId === organizationId) throw new Error("PENDING_OWNER_NOT_FOUND");
    await tx.strategicAxis.updateMany({ where: { organizationId, pendingOwnerEmail: email }, data: { pendingOwnerEmail: null } });
    await tx.strategicObjective.updateMany({ where: { axis: { organizationId }, pendingOwnerEmail: email }, data: { pendingOwnerEmail: null } });
    await tx.initiative.updateMany({ where: { department: { organizationId }, pendingOwnerEmail: email }, data: { pendingOwnerEmail: null } });
    await tx.kPI.updateMany({ where: { department: { organizationId }, pendingOwnerEmail: email }, data: { pendingOwnerEmail: null } });
    await tx.task.updateMany({ where: { initiative: { department: { organizationId } }, pendingAssigneeEmail: email }, data: { pendingAssigneeEmail: null } });
    await tx.pendingUserAccess.delete({ where: { id: pending.id } });
    await tx.auditLog.create({ data: { userId: actor.id, action: "PENDING_USER_ACCESS_REMOVED", entityType: "PendingUserAccess", entityId: pending.id, oldValue: { email, role: pending.role, departmentId: pending.departmentId }, newValue: Prisma.JsonNull } });
  }, { timeout: 20000 }));
  revalidatePath("/users");
  for (const path of ["/axes", "/objectives", "/initiatives", "/kpis", "/tasks"]) revalidatePath(path);
}

export async function syncCorporateDirectory() {
  const actor = await requireAction("manage");
  if (!actor.organizationId || actor.role !== Role.SUPER_ADMIN) throw new Error("FORBIDDEN");
  const companyDomain = readEnv("COMPANY_DOMAIN") ?? "kedan.com.sa";
  const token = await getMicrosoftAccessToken(actor.id);
  const people = await readCorporateDirectory(new MicrosoftGraphClient(token), companyDomain);
  const byEmail = new Map(people.map((person) => [person.email, person]));
  const existing = await db.user.findMany({
    where: { organizationId: actor.organizationId, email: { in: [...byEmail.keys()] } },
    select: { id: true, email: true, name: true },
  });
  const changes = existing.flatMap((user) => {
    const person = byEmail.get(user.email.toLowerCase());
    return person && person.name !== user.name ? [{ id: user.id, name: person.name }] : [];
  });
  for (let start = 0; start < changes.length; start += 50) {
    await withDatabaseRetry(() => db.$transaction(
      changes.slice(start, start + 50).map((change) => db.user.update({ where: { id: change.id }, data: { name: change.name } })),
    ));
  }
  const syncedAt = new Date().toISOString();
  await db.externalEntity.upsert({
    where: { provider_entityType_externalId: { provider: "MICROSOFT_ENTRA", entityType: "CORPORATE_DIRECTORY", externalId: actor.organizationId } },
    create: { provider: "MICROSOFT_ENTRA", entityType: "CORPORATE_DIRECTORY", externalId: actor.organizationId, payload: { domain: companyDomain, syncedAt, people } },
    update: { payload: { domain: companyDomain, syncedAt, people }, lastSeenAt: new Date() },
  });
  await db.auditLog.create({ data: { userId: actor.id, action: "CORPORATE_DIRECTORY_SYNCED", entityType: "Organization", entityId: actor.organizationId,
    newValue: { domain: companyDomain, count: people.length, namesUpdated: changes.length, syncedAt } } });
  revalidatePath("/users");
  return { count: people.length, namesUpdated: changes.length };
}

const updateUserSchema = z.object({
  userId: entityId,
  role: z.nativeEnum(Role),
  administrationId: entityId.or(z.literal("")),
  sectionId: entityId.or(z.literal("")),
  managerId: entityId.or(z.literal("")),
  active: z.enum(["true", "false"]),
});

export async function updateUserAccess(formData: FormData) {
  const actor = await requireAction("manage");
  if (!actor.organizationId) throw new Error("ORGANIZATION_REQUIRED");
  const organizationId = actor.organizationId;

  const result = updateUserSchema.safeParse(Object.fromEntries(formData));
  if (!result.success) throw new Error("INVALID_INPUT");

  const parsed = result.data;
  await withDatabaseRetry(() => db.$transaction(async (tx) => {
    // Serializes access changes for this organization so two requests cannot
    // accidentally demote its last active Super Admin at the same time.
    await tx.$queryRaw(Prisma.sql`
      SELECT "id" FROM "Organization"
      WHERE "id" = ${organizationId}
      FOR UPDATE
    `);

    const units = await tx.department.findMany({ where: { organizationId }, select: { id: true, parentId: true, kind: true, status: true } });
    const next = {
      role: parsed.role,
      departmentId: resolveUserUnit(parsed.administrationId, parsed.sectionId, units),
      managerId: parsed.managerId || null,
      active: parsed.active === "true",
    };

    const target = await tx.user.findFirst({
      where: { id: parsed.userId, organizationId },
      select: { id: true, role: true, active: true, departmentId: true, managerId: true },
    });
    if (!target) throw new Error("USER_NOT_FOUND");

    if (next.managerId) {
      const manager = await tx.user.findFirst({
        where: { id: next.managerId, organizationId, active: true },
        select: { id: true },
      });
      if (!manager) throw new Error("MANAGER_NOT_FOUND");
    }

    const [members, activeSuperAdminCount] = await Promise.all([
      tx.user.findMany({
        where: { organizationId },
        select: { id: true, managerId: true },
      }),
      tx.user.count({
        where: { organizationId, role: Role.SUPER_ADMIN, active: true },
      }),
    ]);

    assertAcyclicParent(
      parsed.userId,
      next.managerId,
      members.map((member) => ({ id: member.id, parentId: member.managerId })),
    );
    assertUserAccessChange({ actorId: actor.id, target, next, activeSuperAdminCount });

    await tx.user.update({
      where: { id: target.id },
      data: next,
    });
    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "USER_ACCESS_UPDATED",
        entityType: "User",
        entityId: target.id,
        oldValue: {
          role: target.role,
          active: target.active,
          departmentId: target.departmentId,
          managerId: target.managerId,
        },
        newValue: next,
      },
    });
  }));

  revalidatePath("/users");
  revalidatePath("/departments");
}
