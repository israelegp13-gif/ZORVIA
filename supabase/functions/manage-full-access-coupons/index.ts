import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Origin": "*",
  "Vary": "Origin",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
});
type Body = {
  action?: "list" | "create" | "set_active";
  label?: string;
  maxRedemptions?: number | null;
  expiresAt?: string | null;
  couponId?: string;
  isActive?: boolean;
};

function generateCouponCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const groups = [0, 4, 8].map((start) =>
    Array.from(bytes.slice(start, start + 4), (byte) => alphabet[byte % alphabet.length]).join("")
  );
  return "ZORVIA-" + groups.join("-");
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ code: "method_not_allowed" }, 405);
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json({ code: "unauthorized" }, 401);

  let body: Body;
  try { body = await request.json(); } catch { return json({ code: "invalid_body" }, 400); }
  if (!body.action || !["list", "create", "set_active"].includes(body.action)) {
    return json({ code: "invalid_request" }, 400);
  }

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return json({ code: "server_configuration_error" }, 503);

  const userClient = createClient(url, anon, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await userClient.auth.getUser(authorization.slice(7));
  if (authError || !authData.user?.id) return json({ code: "unauthorized" }, 401);
  if (authData.user.app_metadata?.zorvia_admin !== true) {
    return json({ code: "platform_admin_required", message: "Acesso restrito à administração da plataforma." }, 403);
  }

  try {
    if (body.action === "list") {
      const { data, error } = await admin.rpc("manage_full_access_coupons", {
        action: "list", actor_id: authData.user.id,
      });
      if (error) throw error;
      return json({ coupons: Array.isArray(data) ? data : [] });
    }

    if (body.action === "create") {
      const max = body.maxRedemptions == null ? null : Number(body.maxRedemptions);
      if (max !== null && (!Number.isInteger(max) || max < 1 || max > 10000)) {
        return json({ code: "invalid_max_redemptions" }, 400);
      }
      const expiry = body.expiresAt ? new Date(body.expiresAt) : null;
      if (expiry && (!Number.isFinite(expiry.getTime()) || expiry.getTime() <= Date.now())) {
        return json({ code: "invalid_expiration" }, 400);
      }
      const code = generateCouponCode();
      const { data, error } = await admin.rpc("manage_full_access_coupons", {
        action: "create",
        actor_id: authData.user.id,
        target_code_hash: await sha256(code),
        target_label: String(body.label || "Acesso completo por 30 dias").slice(0, 100),
        target_max_redemptions: max,
        target_expires_at: expiry?.toISOString() ?? null,
      });
      if (error) throw error;
      return json({ coupon: data, code }, 201);
    }

    if (!body.couponId || !/^[0-9a-f-]{36}$/i.test(body.couponId) || typeof body.isActive !== "boolean") {
      return json({ code: "invalid_request" }, 400);
    }
    const { data, error } = await admin.rpc("manage_full_access_coupons", {
      action: "set_active",
      actor_id: authData.user.id,
      target_coupon_id: body.couponId,
      target_is_active: body.isActive,
    });
    if (error) throw error;
    return json({ coupon: data });
  } catch {
    return json({ code: "coupon_management_failed", message: "Não foi possível atualizar os cupons agora." }, 500);
  }
});
