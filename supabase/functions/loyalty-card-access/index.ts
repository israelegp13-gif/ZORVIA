import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}
function base64Url(bytes: Uint8Array) {
  let binary = "";
  bytes.forEach((byte) => binary += String.fromCharCode(byte));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
function getServiceRoleKey() {
  // supabase-js currently sends its API key as both apikey and Authorization.
  // The legacy service_role value is a JWT and remains compatible with this client setup.
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!key) throw new Error("Backend service role key is not configured.");
  return key;
}
const url = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(url, getServiceRoleKey(), { auth: { persistSession: false, autoRefreshToken: false } });

async function authenticateOwner(request: Request, businessId: string) {
  const bearer = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!bearer) return null;
  const { data, error } = await admin.auth.getUser(bearer);
  if (error || !data.user) return null;
  const { data: owner } = await admin.from("business_members").select("id")
    .eq("business_id", businessId).eq("user_id", data.user.id).eq("role", "owner").maybeSingle();
  return owner ? data.user : null;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Método não permitido." }, 405);
  try {
    const body = await request.json();
    const action = body?.action;

    if (action === "view") {
      const token = typeof body.token === "string" ? body.token : "";
      if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return json({ error: "Cartão indisponível ou link expirado." }, 404);
      const tokenHash = await sha256(token);
      const now = new Date().toISOString();
      const { data: link } = await admin.from("loyalty_card_links").select("id,business_id,membership_id,expires_at")
        .eq("token_hash", tokenHash).is("revoked_at", null).gt("expires_at", now).maybeSingle();
      if (!link) return json({ error: "Cartão indisponível ou link expirado." }, 404);

      const { data: membership } = await admin.from("loyalty_memberships")
        .select("id,status,program_id,customer_id,business_id,loyalty_programs(name,stamps_required,reward_title),customers(full_name),businesses(name,logo_url)")
        .eq("id", link.membership_id).eq("business_id", link.business_id).maybeSingle();
      if (!membership || membership.status !== "active") return json({ error: "Cartão indisponível ou link expirado." }, 404);

      const [rewardResult] = await Promise.all([
        admin.from("loyalty_rewards").select("title_snapshot,status,issued_at,expires_at")
          .eq("business_id", link.business_id).eq("membership_id", link.membership_id).order("issued_at", { ascending: false }).limit(20),
      ]);
      if (rewardResult.error) return json({ error: "Não foi possível carregar o cartão agora." }, 503);

      // Read the complete ledger in bounded pages so the displayed progress never
      // silently becomes inaccurate for long-standing loyalty members.
      const events: { event_type: string; quantity: number; created_at: string }[] = [];
      for (let offset = 0; ; offset += 500) {
        const { data: page, error: ledgerError } = await admin.from("loyalty_ledger")
          .select("event_type,quantity,created_at")
          .eq("business_id", link.business_id).eq("membership_id", link.membership_id)
          .order("created_at", { ascending: false }).range(offset, offset + 499);
        if (ledgerError) return json({ error: "Não foi possível carregar o cartão agora." }, 503);
        events.push(...(page ?? []));
        if (!page || page.length < 500) break;
      }
      const stamps = events.reduce((sum, event) => {
        if (event.event_type === "stamp") return sum + event.quantity;
        if (event.event_type === "reversal") return sum - event.quantity;
        return sum;
      }, 0);
      const program = Array.isArray(membership.loyalty_programs) ? membership.loyalty_programs[0] : membership.loyalty_programs;
      const customer = Array.isArray(membership.customers) ? membership.customers[0] : membership.customers;
      const business = Array.isArray(membership.businesses) ? membership.businesses[0] : membership.businesses;
      const required = Math.max(1, Number(program?.stamps_required ?? 1));
      await admin.from("loyalty_card_links").update({ last_accessed_at: now }).eq("id", link.id);
      return json({
        card: {
          customerFirstName: String(customer?.full_name ?? "Cliente").trim().split(/\s+/)[0],
          businessName: business?.name ?? "Estabelecimento",
          businessLogoUrl: business?.logo_url ?? null,
          programName: program?.name ?? "Programa de fidelidade",
          rewardTitle: program?.reward_title ?? "Benefício especial",
          stampsRequired: required,
          stamps: Math.max(0, stamps % required),
          progressPercent: Math.min(100, Math.max(0, stamps % required) / required * 100),
          rewards: (rewardResult.data ?? []).map((reward) => ({
            title: reward.title_snapshot,
            status: reward.status,
            issuedAt: reward.issued_at,
            expiresAt: reward.expires_at,
          })),
          recentActivity: events.slice(0, 6).map((event) => ({
            type: event.event_type === "stamp" ? "Visita contabilizada" : event.event_type === "reversal" ? "Ajuste de visita" : event.event_type === "reward_issued" ? "Benefício conquistado" : event.event_type === "reward_redeemed" ? "Benefício resgatado" : "Atualização",
            at: event.created_at,
          })),
          expiresAt: link.expires_at,
        },
      });
    }

    if (action !== "issue" && action !== "revoke") return json({ error: "Ação inválida." }, 400);
    const businessId = typeof body.businessId === "string" ? body.businessId : "";
    const membershipId = typeof body.membershipId === "string" ? body.membershipId : "";
    if (!/^[0-9a-f-]{36}$/i.test(businessId) || !/^[0-9a-f-]{36}$/i.test(membershipId)) return json({ error: "Dados inválidos." }, 400);
    const user = await authenticateOwner(request, businessId);
    if (!user) return json({ error: "Acesso não autorizado." }, 403);

    const { data: membership } = await admin.from("loyalty_memberships")
      .select("id,status,business_id,consented_at").eq("id", membershipId).eq("business_id", businessId).maybeSingle();
    if (!membership || membership.status !== "active" || !membership.consented_at) return json({ error: "A cliente precisa ter adesão ativa e consentida." }, 409);

    if (action === "revoke") {
      const { error } = await admin.from("loyalty_card_links").update({ revoked_at: new Date().toISOString() })
        .eq("business_id", businessId).eq("membership_id", membershipId).is("revoked_at", null);
      if (error) return json({ error: "Não foi possível revogar o acesso." }, 500);
      return json({ revoked: true });
    }

    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const token = base64Url(bytes);
    const tokenHash = await sha256(token);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000).toISOString();
    const { error: revokeError } = await admin.from("loyalty_card_links").update({ revoked_at: now.toISOString() })
      .eq("business_id", businessId).eq("membership_id", membershipId).is("revoked_at", null);
    if (revokeError) return json({ error: "Não foi possível atualizar o acesso anterior." }, 500);
    const { error: insertError } = await admin.from("loyalty_card_links").insert({
      business_id: businessId, membership_id: membershipId, token_hash: tokenHash, expires_at: expiresAt, created_by: user.id,
    });
    if (insertError) return json({ error: "Não foi possível gerar o link do cartão." }, 500);
    return json({ token, expiresAt });
  } catch (error) {
    console.error("loyalty-card-access error", error);
    return json({ error: "Não foi possível concluir a solicitação." }, 500);
  }
});
