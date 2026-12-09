import { describe, expect, it } from "vitest";
import { DepartmentKind } from "@prisma/client";
import { resolveUserUnit } from "@/lib/organization-units";

const units = [
  { id: "admin-a", parentId: null, kind: DepartmentKind.ADMINISTRATION, status: "ACTIVE" as const },
  { id: "admin-b", parentId: null, kind: DepartmentKind.ADMINISTRATION, status: "ACTIVE" as const },
  { id: "section-a", parentId: "admin-a", kind: DepartmentKind.SECTION, status: "ACTIVE" as const },
  { id: "inactive", parentId: "admin-a", kind: DepartmentKind.SECTION, status: "INACTIVE" as const },
];

describe("separate administration and section assignment", () => {
  it("stores the section as the effective scope when it belongs to the chosen administration", () => {
    expect(resolveUserUnit("admin-a", "section-a", units)).toBe("section-a");
    expect(resolveUserUnit("admin-a", "", units)).toBe("admin-a");
  });
  it("rejects a section from another administration or an inactive section", () => {
    expect(() => resolveUserUnit("admin-b", "section-a", units)).toThrow("INVALID_SECTION_SELECTION");
    expect(() => resolveUserUnit("admin-a", "inactive", units)).toThrow("INVALID_SECTION_SELECTION");
  });
  it("rejects a section in the administration field", () => {
    expect(() => resolveUserUnit("section-a", "", units)).toThrow("DEPARTMENT_NOT_FOUND");
  });
});
