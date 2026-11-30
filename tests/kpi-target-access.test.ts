import { describe, expect, it } from "vitest";
import { assertKpiTargetMatchesValue } from "@/lib/kpi-target-access";

describe("KPI target value scope", () => {
  it("accepts the KPI department and reporting year", () => {
    expect(() => assertKpiTargetMatchesValue({ kpiDepartmentId: "one", targetDepartmentId: "one", targetYear: 2026, periodYear: 2026 })).not.toThrow();
  });

  it("accepts an organization-wide target without a selected period", () => {
    expect(() => assertKpiTargetMatchesValue({ kpiDepartmentId: "one", targetDepartmentId: null, targetYear: 2026, periodYear: null })).not.toThrow();
  });

  it("rejects another department's target", () => {
    expect(() => assertKpiTargetMatchesValue({ kpiDepartmentId: "one", targetDepartmentId: "two", targetYear: 2026, periodYear: 2026 })).toThrow("KPI_TARGET_DEPARTMENT_MISMATCH");
  });

  it("rejects a target for another reporting year", () => {
    expect(() => assertKpiTargetMatchesValue({ kpiDepartmentId: "one", targetDepartmentId: "one", targetYear: 2026, periodYear: 2027 })).toThrow("KPI_TARGET_PERIOD_MISMATCH");
  });
});
