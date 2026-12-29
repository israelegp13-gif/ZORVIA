import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
});
const url = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const proxySecret = Deno.env.get("PUBLIC_ENTRY_PROXY_SECRET");
if (!serviceKey || !proxySecret) throw new Error("Public entry backend is not configured.");
const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const publicKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
const verifier = createClient(url, publicKey, { auth: { persistSession: false, autoRefreshToken: false } });

async function sha256(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function token() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  bytes.forEach((b) => binary += String.fromCharCode(b));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
async function caller(request: Request) {
  const bearer = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!bearer || !publicKey) return null;
  const { data, error } = await verifier.auth.getUser(bearer);
  return error || !data.user ? null : { id: data.user.id, bearer };
}
Deno.serve(async (request) => {
  if (request.method !== "POST") return json({ error: "Método não permitido." }, 405);
  if (!proxySecret || request.headers.get("x-zorvia-proxy-secret") !== proxySecret) return json({ error: "Acesso não autorizado." }, 403);
  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > 2048) return json({ error: "Solicitação muito grande." }, 413);
    const body = JSON.parse(rawBody);
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Solicitação inválida." }, 400);
    if (body.action === "context") {
      const raw = typeof body.token === "string" ? body.token : "";
      if (!/^[A-Za-z0-9_-]{40,60}$/.test(raw)) return json({ error: "Link indisponível ou revogado." }, 404);
      const { data, error } = await admin.rpc("public_entry_context", { p_token_hash: await sha256(raw) });
      if (error) return json({ error: "Não foi possível carregar o estabelecimento." }, 503);
      if (!data) return json({ error: "Link indisponível ou revogado." }, 404);
      return json(data);
    }
    const user = await caller(request);
    if (!user) return json({ error: "Acesso não autorizado." }, 403);
    const uid = user.id;
    const callerClient = createClient(url, publicKey, {
      global: { headers: { Authorization: `Bearer ${user.bearer}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const businessId = typeof body.businessId === "string" ? body.businessId : "";
    if (!/^[0-9a-f-]{36}$/i.test(businessId)) return json({ error: "Dados inválidos." }, 400);
    if (body.action === "issue") {
      const raw = token();
      const { error } = await callerClient.rpc("issue_business_entry_link", {
        p_business_id: businessId, p_token_hash: await sha256(raw), p_created_by: uid,
      });
      if (error?.message?.includes("business_entry_owner_required")) return json({ error: "Somente owner ou admin pode gerenciar o QR." }, 403);
      if (error) return json({ error: "Não foi possível gerar o QR." }, 500);
      const publicOrigin = request.headers.get("x-zorvia-origin");
      if (!publicOrigin || !/^https:\\/\\//.test(publicOrigin)) return json({ error: "Origem pública não configurada." }, 503);
      return json({ url: new URL("/e/" + raw, publicOrigin).toString() });
    }
    if (body.action === "revoke") {
      const { data, error } = await callerClient.rpc("revoke_business_entry_link", { p_business_id: businessId, p_revoked_by: uid });
      if (error?.message?.includes("business_entry_owner_required")) return json({ error: "Somente owner ou admin pode revogar o QR." }, 403);
      if (error) return json({ error: "Não foi possível revogar o QR." }, 500);
      return json({ revoked: Boolean(data) });
    }
    return json({ error: "Ação inválida." }, 400);
  } catch {
    return json({ error: "Solicitação inválida." }, 400);
  }
});
