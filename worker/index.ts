interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  LOYALTY_CARD_LIMITER: { limit(options: { key: string }): Promise<{ success: boolean }> };
  SUPABASE_URL: string;
  LOYALTY_CARD_PROXY_SECRET: string;
}

const endpoint = "/api/loyalty-card-access";
const upstreamPath = "/functions/v1/loyalty-card-access";

function json(body: unknown, status: number, origin: string) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, private",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Access-Control-Allow-Origin": origin,
      "Vary": "Origin",
    },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== endpoint) return env.ASSETS.fetch(request);

    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin) {
      return json({ error: "Origem não permitida." }, 403, url.origin);
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": url.origin,
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "authorization, apikey, content-type",
          "Access-Control-Max-Age": "600",
          "Vary": "Origin",
        },
      });
    }
    if (request.method !== "POST") {
      return json({ error: "Método não permitido." }, 405, url.origin);
    }

    const contentLength = Number(request.headers.get("Content-Length") ?? "0");
    if (contentLength > 4096) return json({ error: "Solicitação muito grande." }, 413, url.origin);

    const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
    try {
      const { success } = await env.LOYALTY_CARD_LIMITER.limit({ key: `loyalty-card:${ip}` });
      if (!success) {
        return json({ error: "Muitas tentativas. Aguarde um minuto e tente novamente." }, 429, url.origin);
      }
    } catch {
      // Fail closed: if the protection layer is unavailable, do not expose the public endpoint.
      return json({ error: "Proteção temporariamente indisponível." }, 503, url.origin);
    }

    let body: string;
    try {
      body = await request.text();
      if (new TextEncoder().encode(body).byteLength > 4096) {
        return json({ error: "Solicitação muito grande." }, 413, url.origin);
      }
      JSON.parse(body);
    } catch {
      return json({ error: "Solicitação inválida." }, 400, url.origin);
    }

    if (!env.LOYALTY_CARD_PROXY_SECRET) {
      return json({ error: "Proteção do endpoint não configurada." }, 503, url.origin);
    }
    const headers = new Headers({
      "Content-Type": "application/json",
      "x-zorvia-proxy-secret": env.LOYALTY_CARD_PROXY_SECRET,
    });
    const apikey = request.headers.get("apikey");
    const authorization = request.headers.get("Authorization");
    if (apikey) headers.set("apikey", apikey);
    if (authorization) headers.set("Authorization", authorization);

    try {
      const upstream = await fetch(new URL(upstreamPath, env.SUPABASE_URL), {
        method: "POST",
        headers,
        body,
        redirect: "manual",
      });
      const responseHeaders = new Headers(upstream.headers);
      responseHeaders.set("Cache-Control", "no-store, private");
      responseHeaders.set("Referrer-Policy", "no-referrer");
      responseHeaders.set("X-Content-Type-Options", "nosniff");
      responseHeaders.set("Access-Control-Allow-Origin", url.origin);
      responseHeaders.set("Vary", "Origin");
      responseHeaders.delete("Content-Length");
      return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
    } catch {
      return json({ error: "Serviço de cartão temporariamente indisponível." }, 502, url.origin);
    }
  },
};
