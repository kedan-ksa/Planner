import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { MicrosoftGraphClient } from "@/services/microsoft-graph/client";
import { getMicrosoftAccessTokenByProviderAccountId } from "@/services/microsoft-graph/token";
import { PlannerService } from "@/services/planner/service";
import { syncPlan } from "@/services/planner/sync";

export const dynamic = "force-dynamic";

function authorized(request: Request) {
  const expected = process.env.CRON_SECRET || process.env.AUTH_SECRET;
  const actual = request.headers.get("authorization")?.replace(/^Bearer /i, "");
  if (!expected || !actual || expected.length !== actual.length) return false;
  let mismatch = 0;
  for (let index = 0; index < expected.length; index++) mismatch |= expected.charCodeAt(index) ^ actual.charCodeAt(index);
  return mismatch === 0;
}

const scheduleHours: Record<string, number> = { EVERY_HOUR: 1, EVERY_6_HOURS: 6, DAILY: 24 };

export async function POST(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const mappings = await db.plannerPlanMapping.findMany({
    where: { initiativeId: { not: null } },
    include: { connection: { select: { microsoftUserId: true, syncSchedule: true } }, jobs: { orderBy: { startedAt: "desc" }, take: 1, select: { startedAt: true } } },
    take: 200,
  });
  const now = Date.now();
  const due = mappings.filter((mapping) => {
    const lastAttempt = mapping.jobs[0]?.startedAt;
    const hours = scheduleHours[mapping.connection.syncSchedule] ?? 6;
    return !lastAttempt || now - lastAttempt.getTime() >= hours * 60 * 60 * 1000;
  });
  const results: { mappingId: string; status: "success" | "failed"; error?: string }[] = [];
  for (const mapping of due.slice(0, 3)) {
    try {
      const token = await getMicrosoftAccessTokenByProviderAccountId(mapping.connection.microsoftUserId);
      await syncPlan(mapping.id, new PlannerService(new MicrosoftGraphClient(token)));
      results.push({ mappingId: mapping.id, status: "success" });
    } catch (error) {
      results.push({ mappingId: mapping.id, status: "failed", error: error instanceof Error ? error.message : "UNKNOWN_SYNC_ERROR" });
    }
  }
  return NextResponse.json({ processed: results, remaining: Math.max(0, due.length - results.length) });
}
