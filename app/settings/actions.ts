"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAction } from "@/lib/authz";
import { navigationItems } from "@/components/sidebar";

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "لون غير صالح");
const settingsSchema = z.object({
  organizationName: z.string().trim().min(2).max(120),
  platformName: z.string().trim().min(2).max(120),
  primaryColor: color,
  darkColor: color,
  logoUrl: z.union([z.literal(""), z.string().url().startsWith("https://").max(500)]),
});

const configurableModules = new Set<string>(navigationItems.map((item) => item.key).filter((key) => key !== "dashboard" && key !== "settings"));

export async function saveAppearance(formData: FormData) {
  const user = await requireAction("configure");
  const values = settingsSchema.parse(Object.fromEntries(formData));
  const enabled = new Set(formData.getAll("enabledModules").filter((value): value is string => typeof value === "string"));
  if ([...enabled].some((key) => !configurableModules.has(key))) throw new Error("INVALID_MODULE");
  const hiddenModules = [...configurableModules].filter((key) => !enabled.has(key));
  const organizationId = user.organizationId!;
  await db.$transaction(async (tx) => {
    const previous = await tx.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { name: true, platformName: true, primaryColor: true, darkColor: true, logoUrl: true, hiddenModules: true } });
    const next = { name: values.organizationName, platformName: values.platformName, primaryColor: values.primaryColor, darkColor: values.darkColor, logoUrl: values.logoUrl || null, hiddenModules };
    await tx.organization.update({ where: { id: organizationId }, data: next });
    await tx.auditLog.create({ data: { userId: user.id, action: "PLATFORM_APPEARANCE_UPDATED", entityType: "Organization", entityId: organizationId, oldValue: previous, newValue: next } });
  });
  revalidatePath("/", "layout");
  revalidatePath("/settings");
}
