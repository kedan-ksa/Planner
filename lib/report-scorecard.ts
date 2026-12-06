import { kpiAchievement } from "./progress";

export type ScorecardInput = {
  name: string;
  code: string | null;
  direction: "HIGHER_IS_BETTER" | "LOWER_IS_BETTER" | "EXACT_TARGET";
  baseline: number | null;
  target: number | null;
  scheduled: boolean;
  value: number | null;
};

export function buildQuarterScorecard(inputs: ScorecardInput[]) {
  const items = inputs.map((input) => {
    const measurable = input.scheduled && input.target !== null && input.target !== 0 && input.value !== null;
    const achievement = measurable
      ? Math.min(130, Math.round(kpiAchievement(input.value!, input.target!, input.baseline ?? 0, input.direction) * 100) / 100)
      : null;
    return { ...input, achievement };
  });
  const measured = items.filter((item) => item.achievement !== null);
  const average = measured.length
    ? Math.round(measured.reduce((sum, item) => sum + item.achievement!, 0) / measured.length * 100) / 100
    : null;
  return { items, average, measuredCount: measured.length, totalCount: items.length };
}
