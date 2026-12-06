import { describe, expect, it } from "vitest";
import { readCorporateDirectory } from "../services/microsoft-graph/directory";

describe("Microsoft directory import", () => {
  it("reads all pages, uses Entra display names, and limits results to the company domain", async () => {
    const paths: string[] = [];
    const pages = [
      { value: [
        { id: "one", displayName: "أحمد علي", mail: "ahmad@kedan.com.sa", userPrincipalName: "ahmad@kedan.com.sa" },
        { id: "two", displayName: "سارة محمد", mail: null, userPrincipalName: "sara@kedan.com.sa" },
        { id: "guest", displayName: "ضيف", mail: "guest@example.com", userPrincipalName: "guest@example.com" },
      ], "@odata.nextLink": "https://graph.microsoft.com/v1.0/users?$skiptoken=next" },
      { value: [{ id: "three", displayName: "شركة أخرى", mail: "wrong@notkedan.com.sa", userPrincipalName: "worker@kedan.com.sa" }] },
    ];
    const people = await readCorporateDirectory({ request: async <T>(path: string) => { paths.push(path); return pages.shift() as T; } }, "kedan.com.sa");
    expect(paths[0]).toBe("/users?$select=id,displayName,mail,userPrincipalName&$top=999");
    expect(paths).toHaveLength(2);
    expect(people.map((person) => person.email).sort()).toEqual(["ahmad@kedan.com.sa", "sara@kedan.com.sa", "worker@kedan.com.sa"]);
    expect(people.find((person) => person.email === "ahmad@kedan.com.sa")?.name).toBe("أحمد علي");
  });

  it("rejects a pagination URL outside Microsoft Graph", async () => {
    await expect(readCorporateDirectory({ request: async <T>() => ({ value: [], "@odata.nextLink": "https://evil.example/users" }) as T }, "kedan.com.sa"))
      .rejects.toThrow("INVALID_GRAPH_NEXT_LINK");
  });
});
