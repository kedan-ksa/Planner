import Image from "next/image";
import { Bell, Search } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { requireUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { MobileNavigation, Sidebar } from "./sidebar";

const roleNames = { SUPER_ADMIN: "مدير النظام", EXECUTIVE: "الإدارة التنفيذية", DEPARTMENT_MANAGER: "مدير إدارة", DEPARTMENT_MEMBER: "عضو إدارة", VIEWER: "مشاهد" } as const;

export async function DashboardShell({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const [unreadNotifications, organization] = await Promise.all([db.notification.count({ where: { userId: user.id, readAt: null } }), db.organization.findUnique({ where: { id: user.organizationId! }, select: { name: true, primaryColor: true, darkColor: true, platformName: true, logoUrl: true, hiddenModules: true } })]);
  const branding = { organizationName: organization?.name ?? "كدان", platformName: organization?.platformName ?? "الأداء الاستراتيجي", logoUrl: organization?.logoUrl ?? null, hiddenModules: organization?.hiddenModules ?? [] };
  const theme = { "--brand": organization?.primaryColor ?? "#168f88", "--brand-dark": organization?.darkColor ?? "#173f3b" } as CSSProperties;
  return <div className="platform-theme" style={theme}><Sidebar role={user.role} branding={branding}/><main className="min-h-screen lg:mr-64"><header className="sticky top-0 z-10 flex h-16 items-center justify-between border-b border-slate-200 bg-white/90 px-5 backdrop-blur lg:px-8"><div className="flex items-center gap-3"><MobileNavigation role={user.role} branding={branding}/><div className="relative hidden sm:block"><Search className="absolute right-3 top-2.5 text-slate-400" size={17}/><input aria-label="البحث الشامل" className="w-72 rounded-xl bg-slate-100 py-2 pr-10 pl-3 text-sm outline-none focus:ring-2 focus:ring-emerald-600" placeholder="ابحث في المنصة..."/></div></div><div className="flex items-center gap-4"><Link href="/notifications" className="relative rounded-xl border p-2" aria-label={`التنبيهات${unreadNotifications ? `، ${unreadNotifications} غير مقروء` : ""}`}><Bell size={19}/>{unreadNotifications > 0 && <span className="absolute -left-2 -top-2 min-w-5 rounded-full bg-red-600 px-1 text-center text-[10px] font-bold text-white">{unreadNotifications > 99 ? "99+" : unreadNotifications}</span>}</Link><div className="text-left"><div className="text-sm font-bold">{user.name??user.email}</div><div className="text-xs text-slate-500">{roleNames[user.role]}</div></div>{user.image?<Image src={user.image} alt="" width={36} height={36} className="rounded-full"/>:<div className="grid h-9 w-9 place-items-center rounded-full bg-emerald-100 font-bold text-emerald-800">{user.name?.slice(0,1)??"ك"}</div>}</div></header>{children}</main></div>;
}
