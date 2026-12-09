"use client";

import { useState } from "react";
import type { Department } from "@prisma/client";

type Unit = Pick<Department, "id" | "name" | "kind" | "parentId" | "status">;

export function AdministrationSectionFields({ units, selectedUnitId }: { units: Unit[]; selectedUnitId?: string | null }) {
  const selected = units.find((unit) => unit.id === selectedUnitId);
  const [administrationId, setAdministrationId] = useState(selected?.kind === "SECTION" ? selected.parentId ?? "" : selected?.id ?? "");
  const [sectionId, setSectionId] = useState(selected?.kind === "SECTION" ? selected.id : "");
  const sections = units.filter((unit) => unit.kind === "SECTION" && unit.parentId === administrationId && (unit.status === "ACTIVE" || unit.id === sectionId));

  return <>
    <label className="grid gap-1 text-xs text-slate-500">الإدارة
      <select name="administrationId" value={administrationId} onChange={(event) => { setAdministrationId(event.target.value); setSectionId(""); }} className="rounded-lg border bg-white p-2 text-sm text-slate-900">
        <option value="">بدون إدارة</option>
        {units.filter((unit) => unit.kind !== "SECTION" && (unit.status === "ACTIVE" || unit.id === administrationId)).map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
      </select>
    </label>
    <label className="grid gap-1 text-xs text-slate-500">القسم
      <select name="sectionId" value={sectionId} onChange={(event) => setSectionId(event.target.value)} disabled={!administrationId || sections.length === 0} className="rounded-lg border bg-white p-2 text-sm text-slate-900 disabled:bg-slate-50">
        <option value="">بدون قسم</option>
        {sections.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
      </select>
    </label>
  </>;
}
