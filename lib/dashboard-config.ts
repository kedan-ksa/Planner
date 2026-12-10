import { z } from "zod";

export const dashboardConfigSchema = z.object({
  title: z.string().trim().min(2).max(100).default("أداء شركة كدان"),
  subtitle: z.string().trim().max(240).default("البيانات مقيدة بالمؤسسة والصلاحية الحالية، ونسب الإنجاز محسوبة من قاعدة البيانات."),
  layout: z.enum(["STANDARD", "COMPACT"]).default("STANDARD"),
  labels: z.object({
    performance: z.string().trim().min(2).max(60).default("الأداء العام"),
    initiatives: z.string().trim().min(2).max(60).default("إجمالي المبادرات"),
    kpis: z.string().trim().min(2).max(60).default("المؤشرات المحدثة"),
    attention: z.string().trim().min(2).max(60).default("تحتاج تدخلاً"),
    reports: z.string().trim().min(2).max(60).default("تقارير غير مكتملة"),
    axes: z.string().trim().min(2).max(80).default("أداء المحاور الاستراتيجية"),
    readiness: z.string().trim().min(2).max(80).default("جاهزية البيانات"),
    delayed: z.string().trim().min(2).max(80).default("المبادرات التي تحتاج اهتمامًا"),
  }).prefault({}),
  showAxes: z.boolean().default(true),
  showReadiness: z.boolean().default(true),
  showAttention: z.boolean().default(true),
});

export type DashboardConfig = z.infer<typeof dashboardConfigSchema>;

export function readDashboardConfig(value: unknown): DashboardConfig {
  const result = dashboardConfigSchema.safeParse(value);
  return result.success ? result.data : dashboardConfigSchema.parse({});
}
