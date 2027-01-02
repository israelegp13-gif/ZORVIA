import { useEffect, useState } from "react";
import { ArrowRight, CalendarDays, CheckCircle2, Clock3, Gift, LoaderCircle, LockKeyhole, Send, Sparkles } from "lucide-react";
import { getSupabaseClient } from "./lib/supabase";
import "./programs.css";

type Entitlements = { hasSubscription: boolean; planCode: string | null; loyalty: boolean; digital_envelopes: boolean };
type ProgramState = { name: string; status: string } | null;
type LoyaltySummary = { participants: number; redeemed: number };

function statusLabel(status: string | null) {
  if (!status) return "Ainda não configurado";
  if (status === "active") return "Ativo";
  if (status === "paused") return "Pausado";
  if (status === "draft") return "Em configuração";
  if (status === "scheduled") return "Programado";
  if (status === "ended" || status === "canceled") return "Encerrado";
  return status;
}

export default function ProgramsPanel({ businessId, onOpenLoyalty, onOpenDigital, onOpenBilling }: {
  businessId: string; onOpenLoyalty: () => void; onOpenDigital: () => void; onOpenBilling: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [entitlements, setEntitlements] = useState<Entitlements | null>(null);
  const [loyaltyAllowed, setLoyaltyAllowed] = useState(true);
  const [digitalAllowed, setDigitalAllowed] = useState(true);
  const [loyalty, setLoyalty] = useState<ProgramState>(null);
  const [campaigns, setCampaigns] = useState<{ name: string; status: string }[]>([]);
  const [campaignCount, setCampaignCount] = useState(0);
  const [loyaltySummary, setLoyaltySummary] = useState<LoyaltySummary>({ participants: 0, redeemed: 0 });

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      const supabase = getSupabaseClient();
      const [entitlementsResult, loyaltyResult, campaignsResult, participantsResult, redeemedResult] = await Promise.all([
        supabase.rpc("business_program_entitlements", { target_business_id: businessId }),
        supabase.from("loyalty_programs").select("name,status").eq("business_id", businessId)
          .in("status", ["draft", "active", "paused"]).order("created_at", { ascending: false }).limit(1).maybeSingle(),
        supabase.from("digital_envelope_campaigns").select("name,status", { count: "exact" }).eq("business_id", businessId)
          .in("status", ["draft", "scheduled", "active", "paused"]).order("created_at", { ascending: false }).limit(5),
        supabase.from("loyalty_memberships").select("id", { count: "exact", head: true }).eq("business_id", businessId).eq("status", "active"),
        supabase.from("loyalty_rewards").select("id", { count: "exact", head: true }).eq("business_id", businessId).eq("status", "redeemed"),
      ]);
      if (!active) return;
      if (entitlementsResult.error || loyaltyResult.error || campaignsResult.error || participantsResult.error || redeemedResult.error) {
        setError("Não foi possível consultar os programas e os recursos do plano. Tente novamente.");
      } else {
        const snapshot = entitlementsResult.data as Entitlements;
        setEntitlements(snapshot);
        // A tenant without a current subscription is not locked out of setup.
        // When a subscription exists, the server-side entitlement snapshot is authoritative.
        setLoyaltyAllowed(!snapshot.hasSubscription || snapshot.loyalty === true);
        setDigitalAllowed(!snapshot.hasSubscription || snapshot.digital_envelopes === true);
        setLoyalty((loyaltyResult.data as ProgramState) ?? null);
        setCampaigns(campaignsResult.data ?? []);
        setCampaignCount(campaignsResult.count ?? 0);
        setLoyaltySummary({ participants: participantsResult.count ?? 0, redeemed: redeemedResult.count ?? 0 });
      }
      setLoading(false);
    }
    void load().catch(() => { if (active) { setError("Não foi possível carregar os programas."); setLoading(false); } });
    return () => { active = false; };
  }, [businessId]);

  const subscriptionLabel = !entitlements?.hasSubscription ? "Sem assinatura ativa" :
    entitlements.planCode ? `Plano ${entitlements.planCode}` : "Assinatura ativa";

  if (loading) return <section className="programs-panel"><div className="programs-loading"><LoaderCircle className="spin" size={20}/> Carregando programas...</div></section>;

  return <section className="programs-panel">
    <header className="programs-panel-heading"><div><span>RELACIONAMENTO E RECORRÊNCIA</span><h2>Programas</h2><p>Ative experiências que ajudam suas clientes a continuar conectadas ao seu negócio.</p></div><span className="programs-plan-state">{subscriptionLabel}</span></header>
    {error && <p className="programs-error" role="alert">{error}</p>}
    <article className="programs-item">
      <div className="programs-item-icon loyalty"><Gift size={20}/></div>
      <div className="programs-item-copy"><div className="programs-item-title"><h3>Fidelidade</h3><span className={loyalty?.status === "active" ? "is-active" : ""}>{statusLabel(loyalty?.status ?? null)}</span></div><p>{loyalty ? `Programa “${loyalty.name}”. Acompanhe participantes, carimbos e recompensas.` : "Crie um programa de visitas e recompensas para reconhecer quem volta."}</p><small>Incluído em todos os planos · {loyaltySummary.participants} participantes ativos · {loyaltySummary.redeemed} resgates registrados</small></div>
      <button type="button" onClick={onOpenLoyalty} disabled={!loyaltyAllowed || Boolean(error)}>{loyalty ? "Configurar" : "Começar"} <ArrowRight size={16}/></button>
      {!loyaltyAllowed && <div className="programs-locked"><LockKeyhole size={15}/> Recurso não incluído no plano atual <button type="button" onClick={onOpenBilling}>Ver planos</button></div>}
    </article>
    <article className="programs-item">
      <div className="programs-item-icon digital"><Send size={20}/></div>
      <div className="programs-item-copy"><div className="programs-item-title"><h3>Laço Digital</h3><span className={campaigns.some((item) => item.status === "active") ? "is-active" : ""}>{campaigns.some((item) => item.status === "active") ? "Ativo" : campaigns.length ? "Em configuração" : "Ainda não configurado"}</span></div><p>{campaignCount ? `${campaignCount} campanha(s) cadastrada(s).` : "Crie experiências compartilháveis para aproximar novas clientes e estimular indicações."}</p><small>Disponível nos planos Profissional e Premium</small></div>
      <button type="button" onClick={onOpenDigital} disabled={!digitalAllowed || Boolean(error)}>{campaigns.length ? "Gerenciar" : "Configurar"} <ArrowRight size={16}/></button>
      {!digitalAllowed && <div className="programs-locked"><LockKeyhole size={15}/> Disponível a partir do plano Profissional <button type="button" onClick={onOpenBilling}>Ver planos</button></div>}
    </article>
    <article className="programs-item programs-future">
      <div className="programs-item-icon future"><Sparkles size={20}/></div>
      <div className="programs-item-copy"><div className="programs-item-title"><h3>Próximos programas</h3><span>Em evolução</span></div><p>Novas jornadas de relacionamento serão apresentadas aqui quando estiverem disponíveis.</p></div>
      <span className="programs-coming">Em breve</span>
    </article>
    <footer className="programs-panel-foot"><span><CheckCircle2 size={15}/> Recursos e limites consultados no plano do estabelecimento.</span><span><CalendarDays size={14}/> Status atualizado ao abrir esta seção.</span><span><Clock3 size={14}/> A configuração não altera dados de clientes.</span></footer>
  </section>;
}
