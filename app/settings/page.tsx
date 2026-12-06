import Link from "next/link";
import { Palette, PanelsTopLeft, Settings2 } from "lucide-react";
import { DashboardShell } from "@/components/dashboard-shell";
import { navigationItems } from "@/components/sidebar";
import { requireAction } from "@/lib/authz";
import { db } from "@/lib/db";
import { saveAppearance } from "./actions";

export const dynamic = "force-dynamic";

const contentLinks = [
  { label: "المحاور", href: "/axes" }, { label: "الأهداف", href: "/objectives" },
  { label: "المبادرات", href: "/initiatives" }, { label: "المؤشرات", href: "/kpis" },
  { label: "الإدارات", href: "/departments" }, { label: "المستخدمون", href: "/users" },
  { label: "تكامل Planner", href: "/settings/integrations" },
];

export default async function SettingsPage() {
  const user = await requireAction("configure");
  const organization = await db.organization.findUniqueOrThrow({ where: { id: user.organizationId! } });
  const configurable = navigationItems.filter((item) => item.key !== "dashboard" && item.key !== "settings");

  return <DashboardShell><div className="mx-auto max-w-6xl p-5 lg:p-8">
    <div className="flex items-center gap-3"><span className="rounded-xl bg-teal-50 p-3 text-teal-700"><Settings2/></span><div><h1 className="text-2xl font-bold">لوحة التحكم بالمنصة</h1><p className="text-sm text-slate-500">عدّل الهوية والقائمة من هنا، وأدر بيانات كل قسم عبر رابطه المباشر.</p></div></div>
    <div className="mt-6 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
      <form action={saveAppearance} className="card space-y-6 p-6">
        <section><div className="flex items-center gap-2"><Palette className="text-teal-700" size={20}/><h2 className="text-lg font-bold">هوية الواجهة</h2></div><p className="mt-1 text-sm text-slate-500">تظهر التغييرات لجميع مستخدمي المؤسسة بعد الحفظ.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium">اسم الشركة<input name="organizationName" required minLength={2} maxLength={120} defaultValue={organization.name} className="mt-1 w-full rounded-xl border p-3"/></label>
            <label className="text-sm font-medium">اسم المنصة<input name="platformName" required minLength={2} maxLength={120} defaultValue={organization.platformName} className="mt-1 w-full rounded-xl border p-3"/></label>
            <label className="text-sm font-medium">اللون الرئيسي<input name="primaryColor" type="color" defaultValue={organization.primaryColor} className="mt-1 h-12 w-full rounded-xl border p-1"/></label>
            <label className="text-sm font-medium">لون القائمة الجانبية<input name="darkColor" type="color" defaultValue={organization.darkColor} className="mt-1 h-12 w-full rounded-xl border p-1"/></label>
            <label className="text-sm font-medium sm:col-span-2">رابط الشعار الآمن (HTTPS)<input name="logoUrl" type="url" placeholder="https://example.com/logo.svg" defaultValue={organization.logoUrl ?? ""} className="mt-1 w-full rounded-xl border p-3"/><span className="mt-1 block text-xs font-normal text-slate-500">اتركه فارغًا لاستخدام الشعار الحالي.</span></label>
          </div>
        </section>
        <section className="border-t pt-5"><div className="flex items-center gap-2"><PanelsTopLeft className="text-teal-700" size={20}/><h2 className="text-lg font-bold">الأقسام الظاهرة في القائمة</h2></div><p className="mt-1 text-sm text-slate-500">إخفاء القسم يغيّر التنقل فقط، ولا يغيّر صلاحيات المستخدمين أو يحذف البيانات.</p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">{configurable.map(({ key, label }) => <label key={key} className="flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-3 text-sm"><input name="enabledModules" value={key} type="checkbox" defaultChecked={!organization.hiddenModules.includes(key)} className="h-4 w-4 accent-teal-700"/>{label}</label>)}</div>
        </section>
        <button className="rounded-xl bg-[var(--brand)] px-6 py-3 font-bold text-white">حفظ تغييرات الواجهة</button>
      </form>
      <aside className="space-y-5"><section className="card p-6"><h2 className="text-lg font-bold">إدارة المحتوى والإضافات</h2><p className="mt-1 text-sm text-slate-500">افتح القسم المطلوب لإضافة السجلات أو تعديلها.</p><div className="mt-4 grid gap-2">{contentLinks.map(({ label, href }) => <Link key={href} href={href} className="flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-medium hover:border-teal-500 hover:text-teal-700"><span>{label}</span><span aria-hidden>←</span></Link>)}</div></section><section className="rounded-2xl border border-teal-100 bg-teal-50 p-5 text-sm text-teal-900"><b>الصلاحيات</b><p className="mt-1">إظهار قسم في القائمة لا يمنح حق الدخول إليه. عدّل دور المستخدم وإدارته من صفحة المستخدمين.</p></section></aside>
    </div>
  </div></DashboardShell>;
}
