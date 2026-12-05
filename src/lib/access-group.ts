// Groupe Cloudflare Access des amis (« Omnilog – amis ») : l'email d'une demande acceptée y est ajouté, celui d'un compte
// supprimé en est retiré. La règle d'accès d'Omnilog autorise ce groupe.
// Secrets : CF_API_TOKEN (permission « Access: Organizations, Identity Providers, and Groups : Edit », rien d'autre),
// CF_ACCOUNT_ID, ACCESS_GROUP_ID.
// https://developers.cloudflare.com/api/resources/zero_trust/subresources/access/subresources/groups/

export type AccessGroupEnv = Pick<CloudflareEnv, "CF_API_TOKEN" | "CF_ACCOUNT_ID" | "ACCESS_GROUP_ID">;

type Rule = Record<string, unknown>;
interface Group {
  name: string;
  include: Rule[];
  exclude?: Rule[];
  require?: Rule[];
  is_default?: boolean;
}

export const accessGroupConfigured = (env: AccessGroupEnv) => Boolean(env.CF_API_TOKEN && env.CF_ACCOUNT_ID && env.ACCESS_GROUP_ID);

const emailOf = (rule: Rule) => ((rule.email as { email?: unknown } | undefined)?.email as string | undefined)?.toLowerCase();

async function call(env: AccessGroupEnv, method: "GET" | "PUT", body?: Group): Promise<Group> {
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/access/groups/${env.ACCESS_GROUP_ID}`, {
    method,
    headers: { Authorization: `Bearer ${env.CF_API_TOKEN}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json().catch(() => null)) as { success?: boolean; result?: Group; errors?: { message?: string }[] } | null;
  if (!res.ok || !json?.success || !json.result) {
    const detail = json?.errors?.map((e) => e.message).filter(Boolean).join(" ; ");
    throw new Error(`Cloudflare Access : groupe ${method === "GET" ? "illisible" : "non modifié"} (${res.status}${detail ? ` : ${detail}` : ""})`);
  }
  return json.result;
}

/** Ajoute (true) ou retire (false) un email du groupe ; rien ne change s'il y est déjà / n'y est pas. */
export async function setEmailInAccessGroup(env: AccessGroupEnv, email: string, present: boolean): Promise<void> {
  if (!accessGroupConfigured(env)) throw new Error("Secrets CF_API_TOKEN, CF_ACCOUNT_ID ou ACCESS_GROUP_ID manquants.");
  const wanted = email.trim().toLowerCase();
  const group = await call(env, "GET");
  const has = group.include.some((r) => emailOf(r) === wanted);
  if (has === present) return;
  const include = present ? [...group.include, { email: { email: wanted } }] : group.include.filter((r) => emailOf(r) !== wanted);
  // Un groupe Access ne peut pas être vide : le dernier email n'est jamais retiré (ton email y reste).
  if (include.length === 0) return;
  await call(env, "PUT", { name: group.name, include, exclude: group.exclude ?? [], require: group.require ?? [], is_default: group.is_default });
}
