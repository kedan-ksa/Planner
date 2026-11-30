export function assertKpiTargetMatchesValue(input: {
  kpiDepartmentId: string;
  targetDepartmentId: string | null;
  targetYear: number;
  periodYear: number | null;
}) {
  if (input.targetDepartmentId && input.targetDepartmentId !== input.kpiDepartmentId) {
    throw new Error("KPI_TARGET_DEPARTMENT_MISMATCH");
  }
  if (input.periodYear !== null && input.targetYear !== input.periodYear) {
    throw new Error("KPI_TARGET_PERIOD_MISMATCH");
  }
}
