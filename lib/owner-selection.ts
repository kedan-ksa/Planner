import { db } from "@/lib/db";

export function pendingOwnerValue(email: string) { return `pending:${email.toLowerCase()}`; }

export async function resolveOwnerSelection(organizationId: string, value: string, departmentId?: string | null) {
  if (!value) return { ownerId: null, pendingOwnerEmail: null };
  if (value.startsWith("pending:")) {
    const email = value.slice(8).toLowerCase();
    const pending = await db.pendingUserAccess.findUnique({ where: { organizationId_email: { organizationId, email } } });
    if (!pending?.active || pending.appliedAt) throw new Error("PENDING_OWNER_NOT_FOUND");
    if (departmentId && pending.departmentId !== departmentId) throw new Error("OWNER_OUTSIDE_DEPARTMENT");
    return { ownerId: null, pendingOwnerEmail: email };
  }
  const owner = await db.user.findFirst({ where: { id: value, organizationId, active: true }, select: { departmentId: true } });
  if (!owner) throw new Error("OWNER_NOT_FOUND");
  if (departmentId && owner.departmentId !== departmentId) throw new Error("OWNER_OUTSIDE_DEPARTMENT");
  return { ownerId: value, pendingOwnerEmail: null };
}
