import { describe, expect, it } from "vitest";
import { buildQuarterScorecard } from "../lib/report-scorecard";

describe("quarterly strategic scorecard", () => {
  it("caps achievement at 130% and excludes missing or unscheduled values", () => {
    const scorecard = buildQuarterScorecard([
      { name: "الإيرادات", code: "F1-1", target: 100, value: 200, scheduled: true, direction: "HIGHER_IS_BETTER", baseline: 0 },
      { name: "عدد العقود", code: "C2-1", target: 10, value: 5, scheduled: true, direction: "HIGHER_IS_BETTER", baseline: 0 },
      { name: "غير مجدول", code: null, target: 0, value: 0, scheduled: false, direction: "HIGHER_IS_BETTER", baseline: 0 },
      { name: "بلا قياس", code: null, target: 50, value: null, scheduled: true, direction: "HIGHER_IS_BETTER", baseline: 0 },
    ]);
    expect(scorecard.average).toBe(90);
    expect(scorecard.measuredCount).toBe(2);
    expect(scorecard.items.map((item) => item.achievement)).toEqual([130, 50, null, null]);
  });
});
