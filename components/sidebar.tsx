import Link from "next/link";
import type { Role } from "@prisma/client";
import { LayoutDashboard, Target, Milestone, Lightbulb, Gauge, Building2, ListChecks, FileText, ShieldAlert, BadgeCheck, Bell, Plug, Users, Settings, Compass, Menu } from "lucide-react";
import { canView, type NavigationKey } from "@/lib/access-control";

export const navigationItems = [
  { label: "الرئيسية", icon: LayoutDashboard, href: "/", key: "dashboard" },
  { label: "الخطة الاستراتيجية", icon: Compass, href: "/strategy", key: "strategy" },
  { label: "المحاور", icon: Milestone, href: "/axes", key: "axes" },
  { label: "الأهداف", icon: Target, href: "/objectives", key: "objectives" },
  { label: "المبادرات", icon: Lightbulb, href: "/initiatives", key: "initiatives" },
  { label: "المؤشرات", icon: Gauge, href: "/kpis", key: "kpis" },
  { label: "الأقسام", icon: Building2, href: "/departments", key: "departments" },
  { label: "المهام", icon: ListChecks, href: "/tasks", key: "tasks" },
  { label: "التقارير", icon: FileText, href: "/reports", key: "reports" },
  { label: "المخاطر والتحديات", icon: ShieldAlert, href: "/risks", key: "risks" },
  { label: "الاعتمادات", icon: BadgeCheck, href: "/approvals", key: "approvals" },
  { label: "التنبيهات", icon: Bell, href: "/notifications", key: "notifications" },
  { label: "التكاملات", icon: Plug, href: "/settings/integrations", key: "integrations" },
  { label: "المستخدمون", icon: Users, href: "/users", key: "users" },
  { label: "الإعدادات", icon: Settings, href: "/settings", key: "settings" },
] as const;

export type PlatformBranding = { organizationName: string; platformName: string; logoUrl: string | null; hiddenModules: string[] };

function visibleItems(role: Role, hiddenModules: string[]) {
  return navigationItems.filter((item) => canView(role, item.key as NavigationKey) && !hiddenModules.includes(item.key));
}

function Logo({ branding }: { branding: PlatformBranding }) {
  // The administrator may set an HTTPS image URL in the appearance settings.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={branding.logoUrl || "/kedan-mark.svg"} alt={branding.organizationName} className="max-h-10 max-w-16 object-contain"/>;
}

export function Sidebar({ role, branding }: { role: Role; branding: PlatformBranding }) {
  const visible = visibleItems(role, branding.hiddenModules);
  return <aside className="fixed inset-y-0 right-0 hidden w-64 flex-col bg-[var(--brand-dark)] p-5 text-white lg:flex">
    <div className="flex items-center gap-3 border-b border-white/10 pb-5"><div className="grid h-12 w-16 place-items-center rounded-xl bg-white p-1"><Logo branding={branding}/></div><div><div className="font-bold">{branding.platformName}</div><div className="text-xs text-emerald-100/60">{branding.organizationName}</div></div></div>
    <nav className="scrollbar mt-5 flex-1 space-y-1 overflow-y-auto">{visible.map(({ label, icon: Icon, href }, index) => <Link key={href} href={href} prefetch={false} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${index === 0 ? "bg-white/12 text-white" : "text-emerald-50/70 hover:bg-white/8 hover:text-white"}`}><Icon size={18}/>{label}</Link>)}</nav>
    <div className="rounded-xl border border-white/10 bg-white/8 p-3 text-xs text-emerald-50/70">Microsoft Planner<br/><span className="text-white">المزامنة حسب إعداد المؤسسة</span></div>
  </aside>;
}

export function MobileNavigation({ role, branding }: { role: Role; branding: PlatformBranding }) {
  const visible = visibleItems(role, branding.hiddenModules);
  return <details className="relative lg:hidden">
    <summary aria-label="فتح القائمة" className="flex cursor-pointer list-none items-center rounded-xl border border-slate-200 p-2 [&::-webkit-details-marker]:hidden"><Menu size={20}/><span className="mr-2 text-sm font-medium">القائمة</span></summary>
    <nav aria-label="التنقل الرئيسي" className="absolute right-0 top-12 z-30 max-h-[calc(100vh-5rem)] w-64 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
      {visible.map(({ label, icon: Icon, href }) => <Link key={href} href={href} prefetch={false} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-700 hover:bg-emerald-50 focus:bg-emerald-50"><Icon size={18}/>{label}</Link>)}
    </nav>
  </details>;
}
