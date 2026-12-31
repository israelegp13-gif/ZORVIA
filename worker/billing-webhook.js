const WEBHOOK_PATH = "/api/webhooks/asaas";
const UPSTREAM_PATH = "/functions/v1/billing-webhook";
const MAX_BODY_BYTES = 65_536;

const json = (body, status) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  },
});

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== WEBHOOK_PATH) return json({ code: "not_found" }, 404);
    if (request.method !== "POST") return json({ code: "method_not_allowed" }, 405);
    if (!(request.headers.get("Content-Type") || "").toLowerCase().startsWith("application/json")) {
      return json({ code: "invalid_content_type" }, 415);
    }

    const token = request.headers.get("asaas-access-token");
    if (!token) return json({ code: "unauthorized" }, 401);

    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return json({ code: "payload_too_large" }, 413);
    try {
      const payload = JSON.parse(raw);
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("invalid");
    } catch {
      return json({ code: "invalid_payload" }, 400);
    }

    let upstreamUrl;
    try {
      upstreamUrl = new URL(UPSTREAM_PATH, env.SUPABASE_URL);
    } catch {
      return json({ code: "upstream_not_configured" }, 503);
    }

    try {
      const upstream = await fetch(upstreamUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "asaas-access-token": token,
        },
        body: raw,
        redirect: "manual",
      });
      const headers = new Headers(upstream.headers);
      headers.set("Cache-Control", "no-store");
      headers.set("X-Content-Type-Options", "nosniff");
      headers.delete("Content-Length");
      return new Response(upstream.body, { status: upstream.status, headers });
    } catch {
      return json({ code: "upstream_unavailable" }, 502);
    }
  },
};
