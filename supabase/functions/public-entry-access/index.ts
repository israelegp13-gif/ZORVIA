import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" } });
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
  return error || !data.user ? null : { id: data.user.id };
}
const uuid = (value: unknown) => typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value);
const validToken = (value: unknown) => typeof value === "string" && /^[A-Za-z0-9_-]{40,60}$/.test(value);
const validEnvelopeToken = (value: unknown) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
Deno.serve(async (request) => {
  if (request.method !== "POST") return json({ error: "Método não permitido." }, 405);
  if (!proxySecret || request.headers.get("x-zorvia-proxy-secret") !== proxySecret) return json({ error: "Acesso não autorizado." }, 403);
  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > 8192) return json({ error: "Solicitação muito grande." }, 413);
    const body = JSON.parse(rawBody);
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Solicitação inválida." }, 400);
    if (body.action === "friend-issue") {
      if (typeof body.token !== "string" || !/^[a-f0-9]{64}$/.test(body.token)) return json({ error: "Envelope indisponível." }, 404);
      const { data, error } = await admin.rpc("public_rotate_friend_voucher_token", { p_envelope_token_hash: await sha256(body.token) });
      if (error) return json({ error: "Não foi possível reemitir o vale." }, 503);
      if (!data) return json({ error: "Este vale já foi utilizado ou expirou." }, 409);
      return json({ token: data });
    }
    if (body.action === "friend-context") {
      if (typeof body.token !== "string" || !/^[a-f0-9]{64}$/.test(body.token)) return json({ error: "Vale indisponível ou expirado." }, 404);
      const { data, error } = await admin.rpc("public_friend_voucher_context", { p_token_hash: await sha256(body.token) });
      if (error) return json({ error: "Não foi possível carregar o vale da amiga." }, 503);
      if (!data) return json({ error: "Este vale já foi utilizado, expirou ou não está mais disponível." }, 404);
      return json(data);
    }
    if (body.action === "friend-availability") {
      if (typeof body.token !== "string" || !/^[a-f0-9]{64}$/.test(body.token) || !uuid(body.serviceId) || (body.professionalId !== null && body.professionalId !== undefined && !uuid(body.professionalId)) || typeof body.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.day)) return json({ error: "Dados de disponibilidade inválidos." }, 400);
      const { data, error } = await admin.rpc("public_friend_available_slots", { p_token_hash: await sha256(body.token), p_service_id: body.serviceId, p_professional_id: body.professionalId ?? null, p_day: body.day });
      if (error) return json({ error: "Não foi possível consultar os horários." }, 503);
      return json({ slots: Array.isArray(data) ? data : [] });
    }
    if (body.action === "friend-book") {
      if (typeof body.token !== "string" || !/^[a-f0-9]{64}$/.test(body.token) || !uuid(body.serviceId) || (body.professionalId !== null && body.professionalId !== undefined && !uuid(body.professionalId)) || typeof body.startsAt !== "string" || !Number.isFinite(Date.parse(body.startsAt)) || typeof body.customerName !== "string" || body.customerName.trim().length < 2 || body.customerName.trim().length > 120 || typeof body.whatsapp !== "string" || body.whatsapp.length > 30 || body.bookingConsent !== true || typeof body.loyaltyConsent !== "boolean" || typeof body.marketingConsent !== "boolean" || typeof body.reminderConsent !== "boolean" || typeof body.idempotencyKey !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(body.idempotencyKey)) return json({ error: "Confira os dados e os consentimentos obrigatórios." }, 400);
      const cardToken = token();
      const { data, error } = await admin.rpc("public_friend_create_booking", { p_token_hash: await sha256(body.token), p_service_id: body.serviceId, p_professional_id: body.professionalId ?? null, p_starts_at: new Date(body.startsAt).toISOString(), p_customer_name: body.customerName.trim(), p_customer_phone: body.whatsapp, p_booking_consent: true, p_loyalty_consent: body.loyaltyConsent, p_marketing_consent: body.marketingConsent, p_reminder_consent: body.reminderConsent, p_idempotency_key: body.idempotencyKey, p_card_token_hash: body.loyaltyConsent ? await sha256(cardToken) : null, p_card_expires_at: body.loyaltyConsent ? new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString() : null });
      if (error) return json({ error: "Não foi possível confirmar o agendamento." }, 503);
      if (data?.error) {
        const status = data.error === "slot_unavailable" ? 409 : data.error === "friend_voucher_expired" ? 410 : 409;
        const message = data.error === "slot_unavailable" ? "Esse horário acabou de ficar indisponível. Escolha outro." : data.error === "friend_voucher_expired" ? "Este vale expirou ou a campanha foi encerrada." : data.error === "friend_already_referred" ? "Este WhatsApp já utilizou um vale desta campanha." : data.error === "service_unavailable" ? "Esse serviço não está disponível." : "Este vale já foi utilizado ou não está mais disponível.";
        return json({ error: message }, status);
      }
      return json({ booking: { reference: data.bookingReference, startsAt: data.startsAt, endsAt: data.endsAt, serviceName: data.serviceName, professionalName: data.professionalName, durationMinutes: data.durationMinutes, price: data.price, timezone: data.timezone }, loyaltyCardPath: data.loyaltyMembershipId ? "/cartao#" + cardToken : null, newCustomerConversion: Boolean(data.newCustomerConversion) });
    }
    if (body.action === "envelope-context") {
      if (typeof body.token !== "string" || !/^[a-f0-9]{64}$/.test(body.token)) return json({ error: "Envelope indisponível ou já utilizado." }, 404);
      const { data, error } = await admin.rpc("public_digital_envelope_context", { p_token_hash: await sha256(body.token) });
      if (error) return json({ error: "Não foi possível abrir este envelope." }, 503);
      if (!data) return json({ error: "Envelope indisponível ou já utilizado." }, 404);
      return json(data);
    }
    if (body.action === "review-context") {
      if (typeof body.token !== "string" || !/^[a-f0-9]{64}$/.test(body.token)) return json({ error: "Convite de avaliação indisponível ou expirado." }, 404);
      const { data, error } = await admin.rpc("public_business_review_context", { p_token_hash: await sha256(body.token) });
      if (error) return json({ error: "Não foi possível carregar o convite de avaliação." }, 503);
      if (!data) return json({ error: "Este convite expirou ou já foi utilizado." }, 404);
      return json(data);
    }
    if (body.action === "review-submit") {
      if (typeof body.token !== "string" || !/^[a-f0-9]{64}$/.test(body.token) || !Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5 || (body.body !== undefined && (typeof body.body !== "string" || body.body.length > 1000))) return json({ error: "Confira a nota e o comentário." }, 400);
      const { data, error } = await admin.rpc("public_submit_business_review", { p_token_hash: await sha256(body.token), p_rating: body.rating, p_body: typeof body.body === "string" ? body.body.trim() : "" });
      if (error) return json({ error: "Não foi possível registrar sua avaliação." }, 503);
      if (!data) return json({ error: "Este convite expirou, já foi utilizado ou o atendimento não está mais elegível." }, 409);
      return json({ submitted: true });
    }
    if (body.action === "context") {
      if (!validToken(body.token)) return json({ error: "Link indisponível ou revogado." }, 404);
      const { data, error } = await admin.rpc("public_entry_context", { p_token_hash: await sha256(body.token) });
      if (error) return json({ error: "Não foi possível carregar o estabelecimento." }, 503);
      if (!data) return json({ error: "Link indisponível ou revogado." }, 404);
      return json(data);
    }
    if (body.action === "availability" || body.action === "envelope-availability") {
      if (!(body.action === "envelope-availability" ? validEnvelopeToken(body.token) : validToken(body.token)) || !uuid(body.serviceId) ||
          (body.professionalId !== null && body.professionalId !== undefined && !uuid(body.professionalId)) ||
          typeof body.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.day)) {
        return json({ error: "Dados de disponibilidade inválidos." }, 400);
      }
      const { data, error } = await admin.rpc("public_available_slots", {
        p_token_hash: await sha256(body.token), p_service_id: body.serviceId,
        p_professional_id: body.professionalId ?? null, p_day: body.day,
      });
      if (error) return json({ error: "Não foi possível consultar os horários." }, 503);
      return json({ slots: Array.isArray(data) ? data : [] });
    }
    if (body.action === "book" || body.action === "envelope-book") {
      if (!(body.action === "envelope-book" ? validEnvelopeToken(body.token) : validToken(body.token)) || !uuid(body.serviceId) ||
          (body.professionalId !== null && body.professionalId !== undefined && !uuid(body.professionalId)) ||
          typeof body.startsAt !== "string" || !Number.isFinite(Date.parse(body.startsAt)) ||
          typeof body.customerName !== "string" || body.customerName.trim().length < 2 || body.customerName.trim().length > 120 ||
          typeof body.whatsapp !== "string" || body.whatsapp.length > 30 ||
          body.bookingConsent !== true || typeof body.loyaltyConsent !== "boolean" ||
          typeof body.marketingConsent !== "boolean" || (body.reminderConsent !== undefined && typeof body.reminderConsent !== "boolean") ||
          typeof body.idempotencyKey !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(body.idempotencyKey)) {
        return json({ error: "Confira os dados e os consentimentos obrigatórios." }, 400);
      }
      const cardToken = token();
      const cardTokenHash = await sha256(cardToken);
      const cardExpiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();
      const { data, error } = await admin.rpc("public_create_booking", {
        p_token_hash: await sha256(body.token), p_service_id: body.serviceId,
        p_professional_id: body.professionalId ?? null, p_starts_at: new Date(body.startsAt).toISOString(),
        p_customer_name: body.customerName.trim(), p_customer_phone: body.whatsapp,
        p_booking_consent: true, p_loyalty_consent: body.loyaltyConsent,
        p_marketing_consent: body.marketingConsent, p_idempotency_key: body.idempotencyKey,
        p_reminder_consent: body.reminderConsent === true,
        p_card_token_hash: cardTokenHash, p_card_expires_at: cardExpiresAt,
      });
      if (error) return json({ error: "Não foi possível confirmar o agendamento." }, 503);
      if (data?.error) {
        const status = data.error === "slot_unavailable" ? 409 : data.error === "entry_unavailable" ? 404 : data.error === "service_unavailable" || data.error === "envelope_unavailable" ? 409 : 400;
        const message = data.error === "slot_unavailable" ? "Esse horário acabou de ficar indisponível. Escolha outro." :
          data.error === "entry_unavailable" ? "Link indisponível ou revogado." :
          data.error === "service_unavailable" ? "Esse serviço não está disponível." :
          data.error === "envelope_unavailable" ? "Este envelope já foi utilizado ou reservado." :
          data.error === "invalid_whatsapp" ? "Informe um WhatsApp válido." :
          data.error === "invalid_customer_name" ? "Confira o nome informado." :
          "Não foi possível concluir o agendamento.";
        return json({ error: message }, status);
      }
      const membershipId = typeof data?.loyaltyMembershipId === "string" ? data.loyaltyMembershipId : null;
      return json({
        booking: { reference: data.bookingReference, startsAt: data.startsAt, endsAt: data.endsAt, serviceName: data.serviceName, professionalName: data.professionalName, durationMinutes: data.durationMinutes, price: data.price, timezone: data.timezone },
        loyaltyCardPath: membershipId ? "/cartao#" + cardToken : null,
        giftReserved: body.action === "envelope-book",
      });
    }
    if (body.action === "queue") {
      if (!validToken(body.token) || !uuid(body.serviceId) ||
          (body.professionalId !== null && body.professionalId !== undefined && !uuid(body.professionalId)) ||
          typeof body.customerName !== "string" || body.customerName.trim().length < 2 || body.customerName.trim().length > 120 ||
          typeof body.whatsapp !== "string" || body.whatsapp.length > 30 ||
          body.queueConsent !== true ||
          typeof body.idempotencyKey !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(body.idempotencyKey)) {
        return json({ error: "Confira os dados e aceite o aviso para entrar na fila." }, 400);
      }
      const { data, error } = await admin.rpc("public_join_walk_in_queue", {
        p_token_hash: await sha256(body.token),
        p_service_id: body.serviceId,
        p_preferred_professional_id: body.professionalId ?? null,
        p_customer_name: body.customerName.trim(),
        p_customer_phone: body.whatsapp,
        p_queue_consent: true,
        p_idempotency_key: body.idempotencyKey,
      });
      if (error) return json({ error: "Não foi possível entrar na fila agora." }, 503);
      if (data?.error) {
        const status = data.error === "entry_unavailable" ? 404 :
          data.error === "service_unavailable" || data.error === "professional_unavailable" ? 409 : 400;
        const message = data.error === "entry_unavailable" ? "Link indisponível ou revogado." :
          data.error === "service_unavailable" ? "Este serviço não está disponível." :
          data.error === "professional_unavailable" ? "Esta profissional não está disponível." :
          data.error === "invalid_whatsapp" ? "Informe um WhatsApp válido." :
          data.error === "invalid_customer_name" ? "Confira o nome informado." :
          "Confira os dados e tente novamente.";
        return json({ error: message }, status);
      }
      return json({ queue: {
        reference: data.queueReference,
        queueDate: data.queueDate,
        position: data.position,
        status: data.status,
      } });
    }
    const user = await caller(request);
    if (!user) return json({ error: "Acesso não autorizado." }, 403);
    const businessId = typeof body.businessId === "string" ? body.businessId : "";
    if (!uuid(businessId)) return json({ error: "Dados inválidos." }, 400);
    if (body.action === "media-init") {
      const { data: member, error: memberError } = await admin.from("business_members").select("role").eq("business_id", businessId).eq("user_id", user.id).maybeSingle();
      if (memberError || !member || !["owner", "admin", "manager"].includes(member.role)) return json({ error: "Somente a gestão do estabelecimento pode enviar imagens." }, 403);
      const { error: bucketError } = await admin.storage.getBucket("business-media");
      if (bucketError) {
        const { error: createError } = await admin.storage.createBucket("business-media", { public: true, fileSizeLimit: 8 * 1024 * 1024, allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"] });
        if (createError && !/already exists/i.test(createError.message)) return json({ error: "Não foi possível preparar o envio seguro de imagens." }, 503);
      }
      return json({ ready: true, maxBytes: 8 * 1024 * 1024, allowedTypes: ["image/jpeg", "image/png", "image/webp"] });
    }
    if (body.action === "review-issue") {
      if (!uuid(body.appointmentId)) return json({ error: "Atendimento inválido." }, 400);
      const raw = token();
      const { error } = await admin.rpc("issue_business_review_invitation", { p_business_id: businessId, p_appointment_id: body.appointmentId, p_token_hash: await sha256(raw), p_created_by: user.id });
      if (error?.message?.includes("business_review_manager_required")) return json({ error: "Você não tem permissão para convidar avaliações." }, 403);
      if (error?.message?.includes("business_review_requires_completed_visit")) return json({ error: "A avaliação só pode ser solicitada após um atendimento concluído e não estornado." }, 409);
      if (error?.message?.includes("business_review_already_submitted")) return json({ error: "Este atendimento já recebeu uma avaliação." }, 409);
      if (error) return json({ error: "Não foi possível gerar o convite de avaliação." }, 503);
      const publicOrigin = request.headers.get("x-zorvia-origin");
      if (!publicOrigin || !publicOrigin.startsWith("https://")) return json({ error: "Origem pública não configurada." }, 503);
      return json({ url: new URL("/avaliar/" + raw, publicOrigin).toString() });
    }
    if (body.action === "issue") {
      const raw = token();
      const { error } = await admin.rpc("issue_business_entry_link", { p_business_id: businessId, p_token_hash: await sha256(raw), p_created_by: user.id });
      if (error?.message?.includes("business_entry_owner_required")) return json({ error: "Somente owner ou admin pode gerenciar o QR." }, 403);
      if (error) return json({ error: "Não foi possível gerar o QR." }, 500);
      const publicOrigin = request.headers.get("x-zorvia-origin");
      if (!publicOrigin || !publicOrigin.startsWith("https://")) return json({ error: "Origem pública não configurada." }, 503);
      return json({ url: new URL("/e/" + raw, publicOrigin).toString() });
    }
    if (body.action === "revoke") {
      const { data, error } = await admin.rpc("revoke_business_entry_link", { p_business_id: businessId, p_revoked_by: user.id });
      if (error?.message?.includes("business_entry_owner_required")) return json({ error: "Somente owner ou admin pode revogar o QR." }, 403);
      if (error) return json({ error: "Não foi possível revogar o QR." }, 500);
      return json({ revoked: Boolean(data) });
    }
    return json({ error: "Ação inválida." }, 400);
  } catch {
    return json({ error: "Solicitação inválida." }, 400);
  }
});
