import { DepartmentKind } from "@prisma/client";

type Unit = { id: string; parentId: string | null; kind: DepartmentKind; status: "ACTIVE" | "INACTIVE" };

export function resolveUserUnit(administrationId: string, sectionId: string, units: Unit[]): string | null {
  if (!administrationId) {
    if (sectionId) throw new Error("INVALID_SECTION_SELECTION");
    return null;
  }
  const administration = units.find((unit) => unit.id === administrationId);
  if (!administration || administration.kind === DepartmentKind.SECTION || administration.status !== "ACTIVE") throw new Error("DEPARTMENT_NOT_FOUND");
  if (!sectionId) return administration.id;
  const section = units.find((unit) => unit.id === sectionId);
  if (!section || section.kind !== DepartmentKind.SECTION || section.parentId !== administration.id || section.status !== "ACTIVE") throw new Error("INVALID_SECTION_SELECTION");
  return section.id;
}
