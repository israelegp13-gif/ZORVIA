interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  LOYALTY_CARD_LIMITER: { limit(options: { key: string }): Promise<{ success: boolean }> };
  PUBLIC_ENTRY_LIMITER: { limit(options: { key: string }): Promise<{ success: boolean }> };
  SUPABASE_URL: string;
  LOYALTY_CARD_PROXY_SECRET: string;
  PUBLIC_ENTRY_PROXY_SECRET: string;
}
const loyaltyEndpoint="/api/loyalty-card-access";
const publicEndpoint="/api/public-entry-access";
const upstreamPath="/functions/v1/loyalty-card-access";
const publicUpstreamPath="/functions/v1/public-entry-access";
const asaasWebhookEndpoint="/api/webhooks/asaas";
const asaasWebhookUpstreamPath="/functions/v1/billing-webhook";
function json(body: unknown,status:number,origin:string) {
 return new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store, private","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","Access-Control-Allow-Origin":origin,"Vary":"Origin"}});
}
async function sha256(value:string) {
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
 return [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,"0")).join("");
}
async async function proxyAsaasWebhook(request:Request,env:Env):Promise<Response> {
 if(request.method!=="POST") return new Response(JSON.stringify({code:"method_not_allowed"}),{status:405,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
 if(!(request.headers.get("Content-Type")??"").toLowerCase().startsWith("application/json")) return new Response(JSON.stringify({code:"invalid_content_type"}),{status:415,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
 const length=Number(request.headers.get("Content-Length")??"0");
 if(length>65536) return new Response(JSON.stringify({code:"payload_too_large"}),{status:413,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
 const raw=await request.text();
 if(new TextEncoder().encode(raw).byteLength>65536) return new Response(JSON.stringify({code:"payload_too_large"}),{status:413,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
 try { const parsed=JSON.parse(raw); if(!parsed || typeof parsed!=="object" || Array.isArray(parsed)) throw new Error("invalid"); }
 catch { return new Response(JSON.stringify({code:"invalid_payload"}),{status:400,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}}); }
 const token=request.headers.get("asaas-access-token");
 if(!token) return new Response(JSON.stringify({code:"unauthorized"}),{status:401,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
 const headers=new Headers({"Content-Type":"application/json","asaas-access-token":token});
 try {
  const upstream=await fetch(new URL(asaasWebhookUpstreamPath,env.SUPABASE_URL),{method:"POST",headers,body:raw,redirect:"manual"});
  const responseHeaders=new Headers(upstream.headers);
  responseHeaders.set("Cache-Control","no-store");
  responseHeaders.set("X-Content-Type-Options","nosniff");
  responseHeaders.delete("Content-Length");
  return new Response(upstream.body,{status:upstream.status,headers:responseHeaders});
 } catch {
  return new Response(JSON.stringify({code:"upstream_unavailable"}),{status:502,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
 }
}
async function proxyPublicEntry(request:Request,env:Env,url:URL):Promise<Response> {
 const origin=request.headers.get("Origin");
 if(!origin || origin!==url.origin) return json({error:"Origem não permitida."},403,url.origin);
 if(request.method==="OPTIONS") return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":url.origin,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Max-Age":"600","Vary":"Origin"}});
 if(request.method!=="POST") return json({error:"Método não permitido."},405,url.origin);
 if(!(request.headers.get("Content-Type")??"").toLowerCase().startsWith("application/json")) return json({error:"Tipo de conteúdo inválido."},415,url.origin);
 const length=Number(request.headers.get("Content-Length")??"0");
 if(length>8192) return json({error:"Solicitação muito grande."},413,url.origin);
 let raw:string, body:Record<string,unknown>;
 try {
  raw=await request.text();
  if(new TextEncoder().encode(raw).byteLength>8192) return json({error:"Solicitação muito grande."},413,url.origin);
  const parsed=JSON.parse(raw);
  if(!parsed || typeof parsed!=="object" || Array.isArray(parsed)) throw new Error("invalid");
  body=parsed as Record<string,unknown>;
 } catch { return json({error:"Solicitação inválida."},400,url.origin); }
 const action=body.action;
 if(!["context","envelope-context","friend-context","friend-availability","friend-book","friend-issue","issue","revoke","availability","envelope-availability","book","envelope-book","queue"].includes(String(action))) return json({error:"Ação inválida."},400,url.origin);
 const validUuid=(value:unknown)=>typeof value==="string" && /^[0-9a-f-]{36}$/i.test(value);
 const envelopeActions=["envelope-context","envelope-availability","envelope-book","friend-context","friend-availability","friend-book","friend-issue"];
 if(envelopeActions.includes(String(action)) && (typeof body.token!=="string" || !/^[a-f0-9]{64}$/.test(body.token))) return json({error:"Envelope indisponível ou já utilizado."},404,url.origin);
 if(["context","availability","book","queue"].includes(String(action)) && (typeof body.token!=="string" || !/^[A-Za-z0-9_-]{40,60}$/.test(body.token))) return json({error:"Link indisponível ou revogado."},404,url.origin);
 if(["availability","envelope-availability","friend-availability"].includes(String(action)) && (!validUuid(body.serviceId) || (body.professionalId!==null && body.professionalId!==undefined && !validUuid(body.professionalId)) || typeof body.day!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.day))) return json({error:"Dados de disponibilidade inválidos."},400,url.origin);
 if(["book","envelope-book","friend-book"].includes(String(action)) && (!validUuid(body.serviceId) || (body.professionalId!==null && body.professionalId!==undefined && !validUuid(body.professionalId)) || typeof body.startsAt!=="string" || !Number.isFinite(Date.parse(body.startsAt)) || typeof body.customerName!=="string" || body.customerName.trim().length<2 || body.customerName.trim().length>120 || typeof body.whatsapp!=="string" || body.whatsapp.length>30 || body.bookingConsent!==true || typeof body.loyaltyConsent!=="boolean" || typeof body.marketingConsent!=="boolean" || (body.reminderConsent!==undefined && typeof body.reminderConsent!=="boolean") || typeof body.idempotencyKey!=="string" || !/^[A-Za-z0-9_-]{16,128}$/.test(body.idempotencyKey))) return json({error:"Confira os dados e os consentimentos obrigatórios."},400,url.origin);
 if(action==="queue" && (!validUuid(body.serviceId) || (body.professionalId!==null && body.professionalId!==undefined && !validUuid(body.professionalId)) || typeof body.customerName!=="string" || body.customerName.trim().length<2 || body.customerName.trim().length>120 || typeof body.whatsapp!=="string" || body.whatsapp.length>30 || body.queueConsent!==true || typeof body.idempotencyKey!=="string" || !/^[A-Za-z0-9_-]{16,128}$/.test(body.idempotencyKey))) return json({error:"Confira os dados e aceite o aviso para entrar na fila."},400,url.origin);
 if((action==="issue" || action==="revoke") && !validUuid(body.businessId)) return json({error:"Dados inválidos."},400,url.origin);
 const ip=request.headers.get("CF-Connecting-IP")??"unknown";
 const tokenHash=["context","availability","book","envelope-context","envelope-availability","envelope-book","friend-context","friend-availability","friend-book","friend-issue"].includes(String(action)) ? await sha256(String(body.token)) : "management";
 try {
  const {success}=await env.PUBLIC_ENTRY_LIMITER.limit({key:`public-entry:${ip}:${tokenHash}`});
  if(!success) return json({error:"Muitas tentativas. Aguarde um minuto e tente novamente."},429,url.origin);
 } catch { return json({error:"Proteção temporariamente indisponível."},503,url.origin); }
 if(!env.PUBLIC_ENTRY_PROXY_SECRET) return json({error:"Proteção do endpoint não configurada."},503,url.origin);
 const headers=new Headers({"Content-Type":"application/json","x-zorvia-proxy-secret":env.PUBLIC_ENTRY_PROXY_SECRET,"x-zorvia-origin":url.origin});
 for(const name of ["apikey","Authorization"]) { const value=request.headers.get(name); if(value) headers.set(name,value); }
 try {
  const upstream=await fetch(new URL(publicUpstreamPath,env.SUPABASE_URL),{method:"POST",headers,body:raw,redirect:"manual"});
  const responseHeaders=new Headers(upstream.headers);
  responseHeaders.set("Cache-Control","no-store, private"); responseHeaders.set("Referrer-Policy","no-referrer");
  responseHeaders.set("X-Content-Type-Options","nosniff"); responseHeaders.set("Access-Control-Allow-Origin",url.origin);
  responseHeaders.set("Vary","Origin"); responseHeaders.delete("Content-Length");
  return new Response(upstream.body,{status:upstream.status,headers:responseHeaders});
 } catch { return json({error:"Serviço de entrada temporariamente indisponível."},502,url.origin); }
}
export default {
 async fetch(request:Request,env:Env):Promise<Response> {
  const url=new URL(request.url);
  if(url.pathname===asaasWebhookEndpoint) return proxyAsaasWebhook(request,env);
  if(url.pathname===publicEndpoint) return proxyPublicEntry(request,env,url);
  if(url.pathname!==loyaltyEndpoint) return env.ASSETS.fetch(request);
  const origin=request.headers.get("Origin");
  if(origin && origin!==url.origin) return json({error:"Origem não permitida."},403,url.origin);
  if(request.method==="OPTIONS") return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":url.origin,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Max-Age":"600","Vary":"Origin"}});
  if(request.method!=="POST") return json({error:"Método não permitido."},405,url.origin);
  const contentLength=Number(request.headers.get("Content-Length")??"0");
  if(contentLength>4096) return json({error:"Solicitação muito grande."},413,url.origin);
  const ip=request.headers.get("CF-Connecting-IP")??"unknown";
  try { const {success}=await env.LOYALTY_CARD_LIMITER.limit({key:`loyalty-card:${ip}`}); if(!success) return json({error:"Muitas tentativas. Aguarde um minuto e tente novamente."},429,url.origin); }
  catch { return json({error:"Proteção temporariamente indisponível."},503,url.origin); }
  let body:string;
  try { body=await request.text(); if(new TextEncoder().encode(body).byteLength>4096) return json({error:"Solicitação muito grande."},413,url.origin); JSON.parse(body); }
  catch { return json({error:"Solicitação inválida."},400,url.origin); }
  if(!env.LOYALTY_CARD_PROXY_SECRET) return json({error:"Proteção do endpoint não configurada."},503,url.origin);
  const headers=new Headers({"Content-Type":"application/json","x-zorvia-proxy-secret":env.LOYALTY_CARD_PROXY_SECRET});
  for(const name of ["apikey","Authorization"]) { const value=request.headers.get(name); if(value) headers.set(name,value); }
  try {
   const upstream=await fetch(new URL(upstreamPath,env.SUPABASE_URL),{method:"POST",headers,body,redirect:"manual"});
   const responseHeaders=new Headers(upstream.headers); responseHeaders.set("Cache-Control","no-store, private"); responseHeaders.set("Referrer-Policy","no-referrer"); responseHeaders.set("X-Content-Type-Options","nosniff"); responseHeaders.set("Access-Control-Allow-Origin",url.origin); responseHeaders.set("Vary","Origin"); responseHeaders.delete("Content-Length");
   return new Response(upstream.body,{status:upstream.status,headers:responseHeaders});
  } catch { return json({error:"Serviço de cartão temporariamente indisponível."},502,url.origin); }
 }
};
