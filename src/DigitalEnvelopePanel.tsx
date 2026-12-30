import { useEffect, useRef, useState, type FormEvent } from "react";
import { CalendarDays, CheckCircle2, Gift, LoaderCircle, Plus, Sparkles } from "lucide-react";
import QRCode from "./lib/qrcode.js";
import { getSupabaseClient } from "./lib/supabase";
import DigitalEnvelopeResultsPanel from "./DigitalEnvelopeResultsPanel";

type Service = { id: string; name: string; price: number | string; duration_minutes: number };
type Campaign = { id: string; name: string; status: string; starts_on: string; ends_on: string; quantity_total: number; customer_gift: string; friend_gift: string };
type IssuedEnvelope = { id: string; token: string; number: number };
function localDate(offset = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}
function money(value: number | string) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value));
}
export default function DigitalEnvelopePanel({ businessId }: { businessId: string }) {
  const [services, setServices] = useState<Service[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [campaignName, setCampaignName] = useState("Laço Digital");
  const [startsOn, setStartsOn] = useState(() => localDate());
  const [endsOn, setEndsOn] = useState(() => localDate(30));
  const [quantity, setQuantity] = useState("10");
  const [customerGift, setCustomerGift] = useState("");
  const [friendGift, setFriendGift] = useState("");
  const [selectedServices, setSelectedServices] = useState<string[]>([]);
  const [issued, setIssued] = useState<IssuedEnvelope[]>([]);
  const [issuedCampaignId, setIssuedCampaignId] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const qrRefs = useRef<Record<string, HTMLDivElement | null>>({});

  async function refresh() {
    const supabase = getSupabaseClient();
    const [serviceResult, campaignResult] = await Promise.all([
      supabase.from("services").select("id,name,price,duration_minutes").eq("business_id", businessId).eq("is_active", true).gt("price", 0).order("name"),
      supabase.from("digital_envelope_campaigns").select("id,name,status,starts_on,ends_on,quantity_total,customer_gift,friend_gift").eq("business_id", businessId).order("created_at", { ascending: false }),
    ]);
    if (serviceResult.error) throw serviceResult.error;
    if (campaignResult.error) throw campaignResult.error;
    setServices(serviceResult.data ?? []);
    setCampaigns(campaignResult.data ?? []);
  }
  useEffect(() => {
    let active = true;
    const supabase = getSupabaseClient();
    Promise.all([
      supabase.from("services").select("id,name,price,duration_minutes").eq("business_id", businessId).eq("is_active", true).gt("price", 0).order("name"),
      supabase.from("digital_envelope_campaigns").select("id,name,status,starts_on,ends_on,quantity_total,customer_gift,friend_gift").eq("business_id", businessId).order("created_at", { ascending: false }),
    ]).then(([serviceResult,campaignResult]) => {
      if (!active) return;
      if (serviceResult.error) throw serviceResult.error;
      if (campaignResult.error) throw campaignResult.error;
      setServices(serviceResult.data ?? []);
      setCampaigns(campaignResult.data ?? []);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Não foi possível carregar o Laço Digital.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [businessId]);

  useEffect(() => {
    const cleanups = issued.map((item) => {
      const target = qrRefs.current[item.id];
      if (!target) return () => {};
      target.innerHTML = "";
      const url = new URL("/l/" + item.token, window.location.origin).toString();
      const qr = new QRCode(target, { text: url, width: 176, height: 176, colorDark: "#171321", colorLight: "#F4F2F8", correctLevel: QRCode.CorrectLevel.M, useSVG: true });
      return () => { qr.clear(); target.innerHTML = ""; };
    });
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [issued]);

  function toggleService(id: string) {
    setSelectedServices((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }
  async function createDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice(""); setIssued([]);
    try {
      const rpc = getSupabaseClient().rpc as unknown as (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
      const { data, error: rpcError } = await rpc("create_digital_envelope_campaign", {
        target_business_id: businessId,
        target_name: campaignName.trim(),
        target_starts_on: startsOn,
        target_ends_on: endsOn,
        target_quantity: Number(quantity),
        target_customer_gift: customerGift.trim(),
        target_friend_gift: friendGift.trim(),
        target_service_ids: selectedServices,
      });
      if (rpcError) throw new Error(rpcError.message);
      await refresh();
      setNotice("Rascunho criado. Confira o período e os serviços antes de ativar.");
      setIssuedCampaignId(typeof data === "string" ? data : "");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível criar o rascunho.");
    } finally { setBusy(false); }
  }
  async function activate(campaignId: string) {
    setBusy(true); setError(""); setNotice(""); setIssued([]);
    try {
      const rpc = getSupabaseClient().rpc as unknown as (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
      const { data, error: rpcError } = await rpc("activate_digital_envelope_campaign", { target_campaign_id: campaignId });
      if (rpcError) throw new Error(rpcError.message);
      const result = data as { status: string; envelopes: IssuedEnvelope[] } | null;
      if (!result || !Array.isArray(result.envelopes) || result.envelopes.length === 0) throw new Error("A ativação não retornou os QR Codes.");
      setIssued(result.envelopes);
      setIssuedCampaignId(campaignId);
      await refresh();
      setNotice("Campanha ativada. Os QR Codes abaixo são exibidos uma única vez; salve ou imprima antes de sair desta tela.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível ativar a campanha.");
    } finally { setBusy(false); }
  }

  return <section className="entry-manager envelope-manager">
    <div className="entry-manager-icon"><Gift size={20}/></div>
    <div className="entry-manager-copy"><span>RELACIONAMENTO • LAÇO DIGITAL</span><h2>Campanhas de presentes</h2><p>Crie uma campanha, escolha os serviços pagos participantes e gere envelopes individuais com QR Code. O mimo não reduz o preço do serviço.</p></div>
    <form className="envelope-manager-form" onSubmit={createDraft}>
      <label>Nome da campanha<input value={campaignName} onChange={(event) => setCampaignName(event.target.value)} minLength={3} maxLength={80} required/></label>
      <div className="envelope-manager-dates">
        <label><CalendarDays size={14}/> Início<input type="date" value={startsOn} onChange={(event) => setStartsOn(event.target.value)} required/></label>
        <label><CalendarDays size={14}/> Fim<input type="date" value={endsOn} onChange={(event) => setEndsOn(event.target.value)} min={startsOn} required/></label>
      </div>
      <label>Quantidade de envelopes<input type="number" min="1" max="500" value={quantity} onChange={(event) => setQuantity(event.target.value)} required/></label>
      <div className="envelope-manager-gifts">
        <label><span><Sparkles size={13}/> Mimo da cliente</span><input value={customerGift} onChange={(event) => setCustomerGift(event.target.value)} placeholder="Ex.: Hidratação express" minLength={2} maxLength={160} required/></label>
        <label><span><Gift size={13}/> Mimo da amiga</span><input value={friendGift} onChange={(event) => setFriendGift(event.target.value)} placeholder="Ex.: Escova finalizadora" minLength={2} maxLength={160} required/></label>
      </div>
      <div className="envelope-manager-services"><strong>Serviços elegíveis</strong><p>Selecione apenas serviços ativos e pagos. O valor integral continua sendo cobrado.</p>
        {services.length ? services.map((service) => <label key={service.id}><input type="checkbox" checked={selectedServices.includes(service.id)} onChange={() => toggleService(service.id)}/><span>{service.name}</span><small>{service.duration_minutes} min · {money(service.price)}</small></label>) : <div className="entry-empty">Cadastre um serviço ativo com preço maior que zero para usar o Laço Digital.</div>}
      </div>
      <button className="booking-submit" type="submit" disabled={busy || !selectedServices.length}>{busy ? <><LoaderCircle className="spin" size={16}/> Criando...</> : <><Plus size={16}/> Criar rascunho</>}</button>
    </form>
    {loading ? <div className="booking-loading"><LoaderCircle className="spin" size={17}/> Carregando campanhas...</div> :
      <div className="envelope-manager-campaigns"><strong>Campanhas deste estabelecimento</strong>
        {campaigns.length ? campaigns.map((campaign) => <article key={campaign.id} className="envelope-campaign-row">
          <div><strong>{campaign.name}</strong><span>{campaign.starts_on} a {campaign.ends_on} · {campaign.quantity_total} envelopes</span><small>{campaign.customer_gift} · {campaign.friend_gift}</small></div>
          <div className="envelope-campaign-actions"><span data-status={campaign.status}>{campaign.status === "draft" ? "Rascunho" : campaign.status === "active" ? "Ativa" : campaign.status}</span>{campaign.status === "draft" && <button type="button" disabled={busy} onClick={() => activate(campaign.id)}>Ativar e gerar QR</button>}</div>
        </article>) : <div className="entry-empty">Nenhuma campanha criada ainda.</div>}
      </div>}
    {issued.length > 0 && issuedCampaignId && <div className="envelope-issued">
      <div className="envelope-issued-head"><div><strong>QR Codes gerados</strong><span>{issued.length} envelopes • campanha ativada</span></div><button type="button" onClick={() => window.print()}>Imprimir cartões</button></div>
      <div className="envelope-issued-grid">{issued.map((item) => <article className="envelope-issued-card" key={item.id}>
        <div className="envelope-issued-qr" ref={(node) => { qrRefs.current[item.id] = node; }} />
        <strong>Seu presente espera por você</strong><span>Envelope {item.number.toString().padStart(2,"0")}</span>
        <small>{new URL("/l/" + item.token, window.location.origin).toString()}</small>
      </article>)}</div>
      <p className="envelope-issued-note">Por segurança, os tokens puros não são armazenados. Se fechar ou atualizar esta tela, estes QR Codes não poderão ser recuperados.</p>
    </div>}
    <DigitalEnvelopeResultsPanel businessId={businessId} campaigns={campaigns} />
    {notice && <p className="entry-manager-notice"><CheckCircle2 size={14}/>{notice}</p>}
    {error && <p className="entry-manager-error">{error}</p>}
  </section>;
}
