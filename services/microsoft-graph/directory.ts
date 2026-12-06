import { isCorporateEmail } from "@/lib/microsoft-identity";

const GRAPH_ORIGIN = "https://graph.microsoft.com";
const FIRST_PAGE = "/v1.0/users?$select=id,displayName,mail,userPrincipalName&$top=999";

type GraphUser = { id?: string; displayName?: string | null; mail?: string | null; userPrincipalName?: string | null };
type GraphPage = { value: GraphUser[]; "@odata.nextLink"?: string };
export type DirectoryPerson = { microsoftId: string; name: string; email: string; userPrincipalName: string | null };

export async function readCorporateDirectory(
  graph: { request<T>(path: string): Promise<T> },
  companyDomain: string,
): Promise<DirectoryPerson[]> {
  const people = new Map<string, DirectoryPerson>();
  let next: string | undefined = FIRST_PAGE;
  for (let page = 0; next && page < 20; page++) {
    const result: GraphPage = await graph.request<GraphPage>(next);
    for (const person of result.value) {
      if (!person.id) continue;
      const mail = person.mail?.trim().toLowerCase() ?? "";
      const upn = person.userPrincipalName?.trim().toLowerCase() ?? "";
      const email = isCorporateEmail(mail, companyDomain) ? mail : isCorporateEmail(upn, companyDomain) ? upn : null;
      if (!email) continue;
      people.set(person.id, {
        microsoftId: person.id,
        name: person.displayName?.trim() || email.split("@")[0],
        email,
        userPrincipalName: upn || null,
      });
    }
    next = result["@odata.nextLink"];
    if (next && (!next.startsWith(`${GRAPH_ORIGIN}/v1.0/users?`) || new URL(next).origin !== GRAPH_ORIGIN)) {
      throw new Error("INVALID_GRAPH_NEXT_LINK");
    }
  }
  if (next) throw new Error("GRAPH_PAGINATION_LIMIT");
  return [...people.values()].sort((a, b) => a.name.localeCompare(b.name, "ar"));
}
