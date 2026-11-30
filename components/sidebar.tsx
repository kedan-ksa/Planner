import Image from "next/image";
import Link from "next/link";
import type { Role } from "@prisma/client";
import { LayoutDashboard, Target, Milestone, Lightbulb, Gauge, Building2, ListChecks, FileText, ShieldAlert, BadgeCheck, Bell, Plug, Users, Settings, Compass, Menu } from "lucide-react";
import { canView, type NavigationKey } from "@/lib/access-control";

const links = [
  ["الرئيسية", LayoutDashboard, "/", "dashboard"], ["الخطة الاستراتيجية", Compass, "/strategy", "strategy"], ["المحاور", Milestone, "/axes", "axes"],
  ["الأهداف", Target, "/objectives", "objectives"], ["المبادرات", Lightbulb, "/initiatives", "initiatives"], ["المؤشرات", Gauge, "/kpis", "kpis"],
  ["الأقسام", Building2, "/departments", "departments"], ["المهام", ListChecks, "/tasks", "tasks"], ["التقارير", FileText, "/reports", "reports"],
  ["المخاطر والتحديات", ShieldAlert, "/risks", "risks"], ["الاعتمادات", BadgeCheck, "/approvals", "approvals"], ["التنبيهات", Bell, "/notifications", "notifications"],
  ["التكاملات", Plug, "/settings/integrations", "integrations"], ["المستخدمون", Users, "/users", "users"], ["الإعدادات", Settings, "/settings", "settings"],
] as const;

export function Sidebar({ role }: { role: Role }) {
  const visible = links.filter(([, , , key]) => canView(role, key as NavigationKey));
  return <aside className="fixed inset-y-0 right-0 hidden w-64 flex-col bg-[var(--brand-dark)] p-5 text-white lg:flex"><div className="flex items-center gap-3 border-b border-white/10 pb-5"><div className="grid h-12 w-16 place-items-center rounded-xl bg-white p-1"><Image src="/kedan-mark.svg" alt="كدان" width={62} height={34}/></div><div><div className="font-bold">الأداء الاستراتيجي</div><div className="text-xs text-emerald-100/60">مركز القيادة التنفيذي</div></div></div><nav className="scrollbar mt-5 flex-1 space-y-1 overflow-y-auto">{visible.map(([label, Icon, href], index) => <Link key={href} href={href} prefetch={false} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${index === 0 ? "bg-white/12 text-white" : "text-emerald-50/70 hover:bg-white/8 hover:text-white"}`}><Icon size={18}/>{label}</Link>)}</nav><div className="rounded-xl border border-white/10 bg-white/8 p-3 text-xs text-emerald-50/70">Microsoft Planner<br/><span className="text-white">المزامنة حسب إعداد المؤسسة</span></div></aside>;
}

export function MobileNavigation({ role }: { role: Role }) {
  const visible = links.filter(([, , , key]) => canView(role, key as NavigationKey));
  return <details className="relative lg:hidden">
    <summary aria-label="فتح القائمة" className="flex cursor-pointer list-none items-center rounded-xl border border-slate-200 p-2 [&::-webkit-details-marker]:hidden"><Menu size={20}/><span className="mr-2 text-sm font-medium">القائمة</span></summary>
    <nav aria-label="التنقل الرئيسي" className="absolute right-0 top-12 z-30 max-h-[calc(100vh-5rem)] w-64 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
      {visible.map(([label, Icon, href]) => <Link key={href} href={href} prefetch={false} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-700 hover:bg-emerald-50 focus:bg-emerald-50"><Icon size={18}/>{label}</Link>)}
    </nav>
  </details>;
}
