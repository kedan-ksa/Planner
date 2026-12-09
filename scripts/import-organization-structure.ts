import { PrismaPg } from "@prisma/adapter-pg";
import { DepartmentKind, PrismaClient } from "@prisma/client";
import { departmentCode, normalizeArabic } from "../lib/plan-import";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required");
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

// Source: وثيقة الهيكل التنظيمي لشركة كدان، الإصدار 12، الصفحات 7–21.
// Positions and individual names are intentionally excluded: only organizational units are imported.
const units = [
  { code: "ORG-BOARD", name: "مجلس إدارة الشركة", parent: null },
  { code: "ORG-COMMITTEE", name: "اللجنة التنفيذية والاستشارية", parent: "ORG-BOARD" },
  { code: "ORG-CEO", name: "الرئيس التنفيذي", parent: "ORG-BOARD" },
  { code: "ORG-CEO-OFFICE", name: "مكتب الرئيس التنفيذي", parent: "ORG-CEO" },
  { code: "ORG-PLANNING", name: "قسم التخطيط والتطوير", parent: "ORG-CEO" },
  { code: "ORG-MARKETING", name: "إدارة التسويق والإعلام الرقمي", parent: "ORG-CEO", legacy: ["إدارة التسويق والاعلام الرقمي"] },
  { code: "ORG-MARKETING-BD", name: "قسم تطوير الأعمال", parent: "ORG-MARKETING" },
  { code: "ORG-MARKETING-PROJECTS", name: "قسم المشاريع التسويقية", parent: "ORG-MARKETING" },
  { code: "ORG-MARKETING-INFLUENCERS", name: "قسم المؤثرين", parent: "ORG-MARKETING" },
  { code: "ORG-MARKETING-COMMS", name: "قسم الاتصال المؤسسي", parent: "ORG-MARKETING" },
  { code: "ORG-MARKETING-PRODUCTION", name: "وحدة الإنتاج", parent: "ORG-MARKETING" },
  { code: "ORG-EXHIBITIONS", name: "إدارة المعارض والمؤتمرات", parent: "ORG-CEO" },
  { code: "ORG-EXHIBITIONS-BD", name: "قسم تطوير الأعمال", parent: "ORG-EXHIBITIONS" },
  { code: "ORG-EXHIBITIONS-EVENTS", name: "قسم إدارة الفعاليات", parent: "ORG-EXHIBITIONS" },
  { code: "ORG-PROJECTS", name: "إدارة المشاريع التنموية", parent: "ORG-CEO" },
  { code: "ORG-PROJECTS-CONTRACTS", name: "قسم العقود والشراكات", parent: "ORG-PROJECTS" },
  { code: "ORG-PROJECTS-CONTENT", name: "قسم المحتوى الرقمي", parent: "ORG-PROJECTS" },
  { code: "ORG-PROJECTS-IMPACT", name: "قسم الوصول والتأثير", parent: "ORG-PROJECTS" },
  { code: "ORG-SHARED", name: "إدارة الخدمات المشتركة", parent: "ORG-CEO" },
  { code: "ORG-SHARED-HR", name: "قسم الموارد البشرية", parent: "ORG-SHARED" },
  { code: "ORG-SHARED-IT", name: "قسم تقنية المعلومات", parent: "ORG-SHARED" },
  { code: "ORG-FINANCE", name: "الإدارة المالية", parent: "ORG-CEO" },
  { code: "ORG-FINANCE-ACCOUNTS", name: "قسم الحسابات", parent: "ORG-FINANCE" },
] as const;

async function main() {
  const organization = await db.organization.upsert({ where: { code: "KEDAN" }, update: {}, create: { code: "KEDAN", name: "شركة كدان التجارية" } });
  const ids = new Map<string, string>();
  for (const [index, unit] of units.entries()) {
    const kind = unit.name.startsWith("قسم ") || unit.name.startsWith("وحدة ")
      ? DepartmentKind.SECTION
      : ["ORG-BOARD", "ORG-COMMITTEE", "ORG-CEO", "ORG-CEO-OFFICE"].includes(unit.code)
        ? DepartmentKind.GOVERNANCE
        : DepartmentKind.ADMINISTRATION;
    const parentId = unit.parent ? ids.get(unit.parent) : null;
    if (unit.parent && !parentId) throw new Error(`Missing parent: ${unit.parent}`);
    const existing = await db.department.findMany({ where: { organizationId: organization.id }, select: { id: true, code: true, name: true, parentId: true } });
    const names: string[] = [unit.name, ...("legacy" in unit ? unit.legacy : [])];
    const exactCode = existing.find((item) => item.code === unit.code);
    const legacyCode = existing.find((item) => names.some((name) => item.code === departmentCode(name)));
    const matchingName = existing.find((item) => names.some((name) => normalizeArabic(item.name) === normalizeArabic(name)) && (item.parentId === parentId || item.parentId === null));
    const match = exactCode ?? legacyCode ?? matchingName;
    const department = match
      ? await db.department.update({ where: { id: match.id }, data: { name: unit.name, kind, parentId, sortOrder: index } })
      : await db.department.create({ data: { organizationId: organization.id, name: unit.name, code: unit.code, kind, parentId, sortOrder: index } });
    ids.set(unit.code, department.id);
  }
  console.log(`Reconciled ${ids.size} organizational units for ${organization.code}`);
}

main().finally(async () => db.$disconnect());
