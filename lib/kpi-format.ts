export function displayKpiValue(value: number, unit: string | null) {
  const shown = unit === "%" && Math.abs(value) <= 1.3 ? value * 100 : value;
  return `${new Intl.NumberFormat("ar-SA", { maximumFractionDigits: 2 }).format(shown)}${unit === "%" ? "%" : unit ? ` ${unit}` : ""}`;
}
