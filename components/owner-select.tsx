import { pendingOwnerValue } from "@/lib/owner-selection";

type UserOption = { id: string; name: string };
type PendingOption = { email: string; displayName: string | null };

export function OwnerSelect({ name, label, users, pending, ownerId, pendingEmail }: {
  name: string;
  label: string;
  users: UserOption[];
  pending: PendingOption[];
  ownerId?: string | null;
  pendingEmail?: string | null;
}) {
  return <label className="text-sm">{label}<select name={name} defaultValue={pendingEmail ? pendingOwnerValue(pendingEmail) : ownerId ?? ""} className="mt-1 w-full rounded-lg border p-3">
    <option value="">غير مسند</option>
    <optgroup label="مستخدمون دخلوا المنصة">{users.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}</optgroup>
    <optgroup label="مُعدّون قبل تسجيل الدخول">{pending.map((person) => <option key={person.email} value={pendingOwnerValue(person.email)}>{person.displayName || person.email} · {person.email}</option>)}</optgroup>
  </select></label>;
}
