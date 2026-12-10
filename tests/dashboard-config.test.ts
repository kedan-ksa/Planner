import { describe, expect, it } from "vitest";
import { readDashboardConfig } from "@/lib/dashboard-config";

describe("dashboard configuration", () => {
  it("uses the stored labels and layout while filling missing fields", () => {
    const config = readDashboardConfig({ title: "لوحة الأداء", layout: "COMPACT", labels: { kpis: "المقاييس" } });
    expect(config.title).toBe("لوحة الأداء");
    expect(config.layout).toBe("COMPACT");
    expect(config.labels.kpis).toBe("المقاييس");
    expect(config.labels.performance).toBe("الأداء العام");
  });
  it("falls back to defaults for malformed stored settings", () => {
    expect(readDashboardConfig({ layout: "UNKNOWN" }).layout).toBe("STANDARD");
  });
});
