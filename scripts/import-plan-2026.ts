import { readFile } from "node:fs/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  Frequency,
  KpiDirection,
  KpiType,
  PrismaClient,
} from "@prisma/client";
import {
  departmentCode,
  inferKpiType,
  normalizeArabic,
  parseStrategicPlan,
  type PlanSourceData,
} from "../lib/plan-import";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required");

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
const sourcePath = process.argv[2] ?? "data/plan-2026-source.json";
const objectivePrefixes = ["F1", "C1", "C2", "P1", "D1"];

async function main() {
  const source = JSON.parse(await readFile(sourcePath, "utf8")) as PlanSourceData;
  const rows = parseStrategicPlan(source);
  const organization = await db.organization.upsert({
    where: { code: "KEDAN" },
    update: { name: "شركة كدان التجارية" },
    create: { name: "شركة كدان التجارية", code: "KEDAN" },
  });
  const axisNames = [...new Set(rows.map((row) => row.axis))];
  const legacyAxisNames = new Map([["العملاء", "العملاء والتسويق"]]);
  const legacyObjectiveNames = new Map([["زيادة المبيعات في القطاعات المستهدفة", "زيادة المبيعات في قطاعات الشركة"]]);

  for (const [axisIndex, axisName] of axisNames.entries()) {
    let axis = await db.strategicAxis.findFirst({
      where: { organizationId: organization.id, title: { in: [axisName, legacyAxisNames.get(axisName) ?? axisName] } },
    });
    axis ??= await db.strategicAxis.create({
      data: {
        organizationId: organization.id,
        title: axisName,
        weight: 100 / axisNames.length,
        startDate: new Date("2026-01-01T00:00:00.000Z"),
        endDate: new Date("2027-12-31T23:59:59.999Z"),
      },
    });
    if (axis.title !== axisName) axis = await db.strategicAxis.update({ where: { id: axis.id }, data: { title: axisName } });

    const axisRows = rows.filter((row) => row.axis === axisName);
    const objectiveNames = [...new Set(axisRows.map((row) => row.objective))];
    for (const objectiveName of objectiveNames) {
      const objectiveRows = axisRows.filter((row) => row.objective === objectiveName);
      const departmentName = objectiveRows[0].department;
      const department = await db.department.upsert({
        where: {
          organizationId_code: {
            organizationId: organization.id,
            code: departmentCode(departmentName),
          },
        },
        update: { name: departmentName },
        create: {
          organizationId: organization.id,
          name: departmentName,
          code: departmentCode(departmentName),
        },
      });
      let objective = await db.strategicObjective.findFirst({
        where: { axisId: axis.id, title: { in: [objectiveName, legacyObjectiveNames.get(objectiveName) ?? objectiveName] } },
      });
      objective ??= await db.strategicObjective.create({
        data: {
          axisId: axis.id,
          departmentId: department.id,
          title: objectiveName,
          weight: 100 / objectiveNames.length,
          startDate: new Date("2026-01-01T00:00:00.000Z"),
          endDate: new Date("2027-12-31T23:59:59.999Z"),
        },
      });
      if (objective.title !== objectiveName) objective = await db.strategicObjective.update({ where: { id: objective.id }, data: { title: objectiveName } });

      for (const row of objectiveRows) {
        const ownerDepartment = await db.department.upsert({
          where: {
            organizationId_code: {
              organizationId: organization.id,
              code: departmentCode(row.department),
            },
          },
          update: { name: row.department },
          create: {
            organizationId: organization.id,
            name: row.department,
            code: departmentCode(row.department),
          },
        });
        const target = row.target2026 ?? row.overallTarget ?? 0;
        const objectiveKpiNames = [...new Set(objectiveRows.map((item) => item.kpi))];
        const allObjectiveNames = [...new Set(rows.map((item) => item.objective))];
        const prefix = objectivePrefixes[allObjectiveNames.indexOf(objectiveName)];
        const code = prefix ? `${prefix}-${objectiveKpiNames.indexOf(row.kpi) + 1}` : null;
        let kpi = await db.kPI.findFirst({
          where: { objectiveId: objective.id, name: row.kpi },
        });
        const kpiType = (row.kpi.includes("أصول الشركة") ? KpiType.PERCENTAGE : inferKpiType(row.kpi)) as KpiType;
        const data = {
          code,
          name: row.kpi,
          axisId: axis.id,
          objectiveId: objective.id,
          departmentId: ownerDepartment.id,
          type: kpiType,
          direction: row.kpi.includes("تخفيض نسبة التكاليف") ? KpiDirection.LOWER_IS_BETTER : KpiDirection.HIGHER_IS_BETTER,
          target,
          unit: kpiType === KpiType.PERCENTAGE ? "%" : null,
          weight: 100 / objectiveRows.length,
          frequency: Frequency.QUARTERLY,
          dataSource: row.approved
            ? "الخطة الاستراتيجية المعتمدة 2026–2028"
            : "مستهدفات الخطة الاستراتيجية 2026–2027",
        };
        kpi = kpi
          ? await db.kPI.update({ where: { id: kpi.id }, data })
          : await db.kPI.create({ data });

        for (const [year, targetValue] of [[2026, row.target2026], [2027, row.target2027]] as const) {
          if (targetValue === null) continue;
          // Correct a former workbook owner when it has no recorded measurements.
          // Historical values keep their original target row for auditability.
          const previous = await db.kPITarget.findFirst({
            where: { kpiId: kpi.id, year, departmentId: { not: ownerDepartment.id } },
            include: { _count: { select: { values: true } } },
          });
          if (previous && previous._count.values === 0) {
            const currentTarget = await db.kPITarget.findUnique({ where: { kpiId_departmentId_year: { kpiId: kpi.id, departmentId: ownerDepartment.id, year } } });
            if (!currentTarget) await db.kPITarget.update({ where: { id: previous.id }, data: { departmentId: ownerDepartment.id } });
          }
          await db.kPITarget.upsert({
            where: { kpiId_departmentId_year: { kpiId: kpi.id, departmentId: ownerDepartment.id, year } },
            update: { targetValue, note: row.note },
            create: { kpiId: kpi.id, departmentId: ownerDepartment.id, year, targetValue, note: row.note },
          });
        }

        for (const [index, targetValue] of row.quarterlyTargets.entries()) {
          if (targetValue === null) continue;
          await db.kPIQuarterTarget.upsert({
            where: { kpiId_year_quarter: { kpiId: kpi.id, year: 2026, quarter: index + 1 } },
            update: { targetValue, scheduled: targetValue !== 0 },
            create: { kpiId: kpi.id, year: 2026, quarter: index + 1, targetValue, scheduled: targetValue !== 0 },
          });
        }

        await db.externalEntity.upsert({
          where: {
            provider_entityType_externalId: {
              provider: "KEDAN_EXCEL",
              entityType: "KPI_TARGET",
              externalId: `2026:${normalizeArabic(row.axis)}:${normalizeArabic(row.objective)}:${normalizeArabic(row.kpi)}`,
            },
          },
          update: { payload: { ...row, kpiId: kpi.id, source: source.sources.targets } },
          create: {
            provider: "KEDAN_EXCEL",
            entityType: "KPI_TARGET",
            externalId: `2026:${normalizeArabic(row.axis)}:${normalizeArabic(row.objective)}:${normalizeArabic(row.kpi)}`,
            payload: { ...row, kpiId: kpi.id, source: source.sources.targets },
          },
        });
      }
    }

    process.stdout.write(`Imported axis ${axisIndex + 1}/${axisNames.length}: ${axisName}\n`);
  }

  if (source.initiatives.length && source.sources.initiatives) await db.externalEntity.upsert({
    where: {
      provider_entityType_externalId: {
        provider: "KEDAN_EXCEL",
        entityType: "OPERATIONAL_PLAN_DRAFT",
        externalId: "projects-development:2025:draft",
      },
    },
    update: { payload: { rows: source.initiatives, source: source.sources.initiatives } },
    create: {
      provider: "KEDAN_EXCEL",
      entityType: "OPERATIONAL_PLAN_DRAFT",
      externalId: "projects-development:2025:draft",
      payload: { rows: source.initiatives, source: source.sources.initiatives },
    },
  });
  process.stdout.write(`Imported ${rows.length} KPI target rows.\n`);
}

main().finally(() => db.$disconnect());
