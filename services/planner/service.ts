import { MicrosoftGraphClient } from "@/services/microsoft-graph/client";

type Page<T> = { value: T[]; "@odata.nextLink"?: string };
export type PlannerTask = { id: string; planId: string; bucketId: string; title: string; percentComplete: number; priority: number; startDateTime?: string; dueDateTime?: string; assignments: Record<string, unknown>; "@odata.etag"?: string };

export class PlannerService {
  constructor(private graph: MicrosoftGraphClient) {}

  private async allPages<T>(path: string): Promise<Page<T>> {
    const value: T[] = [];
    let next: string | undefined = path;
    for (let page = 0; next && page < 100; page++) {
      const result: Page<T> = await this.graph.request<Page<T>>(next);
      value.push(...result.value);
      next = result["@odata.nextLink"];
      if (next && !next.startsWith("https://graph.microsoft.com/v1.0/")) throw new Error("INVALID_GRAPH_NEXT_LINK");
    }
    if (next) throw new Error("GRAPH_PAGINATION_LIMIT");
    return { value };
  }

  getMyPlans() { return this.allPages<{ id: string; title: string }>("/me/planner/plans"); }
  getPlans(groupId: string) { return this.allPages<{ id: string; title: string }>(`/groups/${encodeURIComponent(groupId)}/planner/plans`); }
  getBuckets(planId: string) { return this.allPages<{ id: string; name: string; planId: string }>(`/planner/plans/${encodeURIComponent(planId)}/buckets`); }
  getTasks(planId: string) { return this.allPages<PlannerTask>(`/planner/plans/${encodeURIComponent(planId)}/tasks`); }
  getTaskDetails(taskId: string) { return this.graph.request<{ description: string; references: Record<string, unknown>; checklist: Record<string, unknown> }>(`/planner/tasks/${encodeURIComponent(taskId)}/details`); }
}
