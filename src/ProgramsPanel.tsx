import { useEffect, useState } from "react";
import { ArrowRight, CalendarDays, CheckCircle2, Clock3, Gift, LoaderCircle, LockKeyhole, Send, Sparkles } from "lucide-react";
import { getSupabaseClient } from "./lib/supabase";
import "./programs.css";

type Subscription = { id: string; plan_code: string; status: string; trial_ends_at: string | null; current_period_ends_at: string | null };
type ProgramState = { name: string; status: string } | null;

function statusLabel(status: string | null) {
  if (!status) return "Ainda não configurado";
  if (status === "active") return "Ativo";
  if (status === "paused") return "Pausado";
  if (status === "draft") return "Em configuração";
  if (status === "scheduled") return "Programado";
  if (status === "ended" || status === "canceled") return "Encerrado";
  return status;
}

export default function ProgramsPanel({ businessId, onOpenLoyalty, onOpenDigital }: {
  businessId: string; onOpenLoyalty: () => void; onOpenDigital: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [loyaltyAllowed, setLoyaltyAllowed] = useState(true);
  const [digitalAllowed, setDigitalAllowed] = useState(true);
  const [loyalty, setLoyalty] = useState<ProgramState>(null);
  const [campaigns, setCampaigns] = useState<{ name: string; status: string }[]>([]);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      const supabase = getSupabaseClient();
      const [subscriptionResult, loyaltyFeature, digitalFeature, loyaltyResult, campaignsResult] = await Promise.all([
        supabase.from("business_subscriptions").select("id,plan_code,status,trial_ends_at,current_period_ends_at")
          .eq("business_id", businessId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
        supabase.rpc("business_feature_enabled", { target_business_id: businessId, target_feature: "loyalty" }),
        supabase.rpc("business_feature_enabled", { target_business_id: businessId, target_feature: "digital_envelopes" }),
        supabase.from("loyalty_programs").select("name,status").eq("business_id", businessId)
          .in("status", ["draft", "active", "paused"]).order("created_at", { ascending: false }).limit(1).maybeSingle(),
        supabase.from("digital_envelope_campaigns").select("name,status").eq("business_id", businessId)
          .in("status", ["draft", "scheduled", "active", "paused"]).order("created_at", { ascending: false }).limit(5),
      ]);
      if (!active) return;
      if (subscriptionResult.error || loyaltyFeature.error || digitalFeature.error || loyaltyResult.error || campaignsResult.error) {
        setError("Não foi possível consultar os programas e os recursos do plano. Tente novamente.");
      } else {
        const currentSubscription = subscriptionResult.data as Subscription | null;
        setSubscription(currentSubscription);
        // A tenant without a subscription is not locked out of setup. Once a subscription exists,
        // access follows the server-side entitlement predicate.
        setLoyaltyAllowed(!currentSubscription || loyaltyFeature.data === true);
        setDigitalAllowed(!currentSubscription || digitalFeature.data === true);
        setLoyalty((loyaltyResult.data as ProgramState) ?? null);
        setCampaigns(campaignsResult.data ?? []);
      }
      setLoading(false);
    }
    void load().catch(() => { if (active) { setError("Não foi possível carregar os programas."); setLoading(false); } });
    return () => { active = false; };
  }, [businessId]);

  const subscriptionLabel = !subscription ? "Configuração disponível" :
    subscription.status === "trial" ? "Período de avaliação" :
    subscription.status === "active" ? "Assinatura ativa" :
    subscription.status === "past_due" ? "Assinatura pendente" : "Assinatura encerrada";

  if (loading) return <section className="programs-panel"><div className="programs-loading"><LoaderCircle className="spin" size={20}/> Carregando programas...</div></section>;

  return <section className="programs-panel">
    <header className="programs-panel-heading"><div><span>RELACIONAMENTO E RECORRÊNCIA</span><h2>Programas</h2><p>Ative experiências que ajudam suas clientes a continuar conectadas ao seu negócio.</p></div><span className="programs-plan-state">{subscriptionLabel}</span></header>
    {error && <p className="programs-error" role="alert">{error}</p>}
    <article className="programs-item">
      <div className="programs-item-icon loyalty"><Gift size={20}/></div>
      <div className="programs-item-copy"><div className="programs-item-title"><h3>Fidelidade</h3><span className={loyalty?.status === "active" ? "is-active" : ""}>{statusLabel(loyalty?.status ?? null)}</span></div><p>{loyalty ? `Programa “${loyalty.name}”. Acompanhe participantes, carimbos e recompensas.` : "Crie um programa de visitas e recompensas para reconhecer quem volta."}</p><small>Incluído em todos os planos</small></div>
      <button type="button" onClick={onOpenLoyalty} disabled={!loyaltyAllowed || Boolean(error)}>{loyalty ? "Configurar" : "Começar"} <ArrowRight size={16}/></button>
      {!loyaltyAllowed && <div className="programs-locked"><LockKeyhole size={15}/> Recurso não incluído no plano atual</div>}
    </article>
    <article className="programs-item">
      <div className="programs-item-icon digital"><Send size={20}/></div>
      <div className="programs-item-copy"><div className="programs-item-title"><h3>Laço Digital</h3><span className={campaigns.some((item) => item.status === "active") ? "is-active" : ""}>{campaigns.some((item) => item.status === "active") ? "Ativo" : campaigns.length ? "Em configuração" : "Ainda não configurado"}</span></div><p>{campaigns.length ? `${campaigns.length} campanha(s) cadastrada(s). ${campaigns[0].name} é a mais recente.` : "Crie experiências compartilháveis para aproximar novas clientes e estimular indicações."}</p><small>Disponível nos planos Profissional e Premium</small></div>
      <button type="button" onClick={onOpenDigital} disabled={!digitalAllowed || Boolean(error)}>{campaigns.length ? "Gerenciar" : "Configurar"} <ArrowRight size={16}/></button>
      {!digitalAllowed && <div className="programs-locked"><LockKeyhole size={15}/> Disponível a partir do plano Profissional · Ver planos na Assinatura</div>}
    </article>
    <article className="programs-item programs-future">
      <div className="programs-item-icon future"><Sparkles size={20}/></div>
      <div className="programs-item-copy"><div className="programs-item-title"><h3>Próximos programas</h3><span>Em evolução</span></div><p>Novas jornadas de relacionamento serão apresentadas aqui quando estiverem disponíveis.</p></div>
      <span className="programs-coming">Em breve</span>
    </article>
    <footer className="programs-panel-foot"><span><CheckCircle2 size={15}/> Recursos e limites consultados no plano do estabelecimento.</span><span><CalendarDays size={14}/> Status atualizado ao abrir esta seção.</span><span><Clock3 size={14}/> A configuração não altera dados de clientes.</span></footer>
  </section>;
}
