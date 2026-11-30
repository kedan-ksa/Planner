import { describe, expect, it, vi } from "vitest";
import { PlannerService } from "@/services/planner/service";
import { MicrosoftGraphClient } from "@/services/microsoft-graph/client";

describe("Planner pagination", () => {
  it("imports tasks from every Microsoft Graph page", async () => {
    const request = vi.fn()
      .mockResolvedValueOnce({ value: [{ id: "first" }], "@odata.nextLink": "https://graph.microsoft.com/v1.0/planner/plans/plan/tasks?$skiptoken=next" })
      .mockResolvedValueOnce({ value: [{ id: "second" }] });
    const service = new PlannerService({ request } as unknown as MicrosoftGraphClient);
    const result = await service.getTasks("plan");
    expect(result.value.map((task) => task.id)).toEqual(["first", "second"]);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("rejects a continuation URL outside Microsoft Graph", async () => {
    const request = vi.fn().mockResolvedValue({ value: [], "@odata.nextLink": "https://example.com/steal" });
    const service = new PlannerService({ request } as unknown as MicrosoftGraphClient);
    await expect(service.getTasks("plan")).rejects.toThrow("INVALID_GRAPH_NEXT_LINK");
  });
});
