import { useEffect, useState } from "react";
import { ArrowRight, Check, CreditCard, LoaderCircle, ReceiptText, ShieldCheck, Sparkles } from "lucide-react";
import { getSupabaseClient } from "./lib/supabase";

type PlanCode = "essencial" | "profissional" | "premium";
type Plan = { code: PlanCode; name: string; amount_cents: number; trial_days: number; features: Record<string, boolean> };
type Subscription = { id: string; plan_code: PlanCode; status: "trial" | "active" | "past_due" | "canceled"; amount_cents: number; trial_ends_at: string | null; current_period_ends_at: string };
type PaymentMethod = "credit_card" | "boleto_pix";
const featureLabels: Record<string, string> = { loyalty: "Fidelidade e relacionamento", appointments: "Agenda inteligente", public_qr: "Entrada pública por QR", whatsapp_reminders: "Lembretes por WhatsApp", reactivation: "Campanhas de reativação" };
const money = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
const statusLabels = { trial: "Período de avaliação", active: "Assinatura ativa", past_due: "Pagamento pendente", canceled: "Assinatura encerrada" };

export default function BillingPanel({ businessId, businessName, userId }: { businessId: string; businessName: string; userId: string }) {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<PlanCode>("profissional");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("credit_card");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function refresh() {
    setLoading(true);
    try {
      const supabase = getSupabaseClient();
      const [planResult, subscriptionResult] = await Promise.all([
        supabase.from("subscription_plans").select("code,name,amount_cents,trial_days,features").eq("is_active", true).order("sort_order"),
        supabase.from("business_subscriptions").select("id,plan_code,status,amount_cents,trial_ends_at,current_period_ends_at").eq("business_id", businessId).in("status", ["trial", "active", "past_due"]).order("created_at", { ascending: false }).limit(1),
      ]);
      if (planResult.error) throw planResult.error;
      if (subscriptionResult.error) throw subscriptionResult.error;
      const available = (planResult.data ?? []) as Plan[];
      setPlans(available);
      if (available.length && !available.some((plan) => plan.code === selectedPlan)) setSelectedPlan(available[0].code);
      setSubscription((subscriptionResult.data?.[0] as Subscription | undefined) ?? null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar os planos.");
    } finally { setLoading(false); }
  }

  useEffect(() => { void refresh(); }, [businessId, userId]);

  async function startTrial() {
    setBusy(true); setError(""); setNotice("");
    try {
      const { error: trialError } = await getSupabaseClient().rpc("start_business_trial", { target_business_id: businessId, target_plan_code: selectedPlan });
      if (trialError) throw trialError;
      setNotice("Seu período de avaliação de 14 dias começou. Nenhum cartão foi solicitado.");
      await refresh();
    } catch (trialError) {
      const message = trialError instanceof Error ? trialError.message : "";
      if (/business_owner_required|42501/.test(message)) setError("Somente a pessoa proprietária do estabelecimento pode iniciar a avaliação.");
      else if (/business_trial_already_used_or_subscription_exists/.test(message)) setError("Este estabelecimento já utilizou a avaliação ou possui uma assinatura.");
      else setError("Não foi possível iniciar a avaliação agora. Tente novamente ou fale com o suporte.");
    } finally { setBusy(false); }
  }

  async function beginCheckout() {
    setBusy(true); setError(""); setNotice("");
    try {
      const { data, error: checkoutError } = await getSupabaseClient().functions.invoke("billing-checkout", { body: { businessId, planCode: selectedPlan, paymentMethod } });
      if (checkoutError) {
        const context = checkoutError.context as Response | undefined;
        if (context) {
          const payload = await context.clone().json().catch(() => ({})) as { code?: string; message?: string };
          if (payload.code === "asaas_sandbox_not_configured") throw new Error("O Sandbox do Asaas ainda não está conectado. A integração está preparada, mas falta configurar a chave de teste como segredo no ambiente.");
          if (payload.code === "subscription_exists") throw new Error("Este estabelecimento já possui uma avaliação ou assinatura em andamento.");
          if (payload.message) throw new Error(payload.message);
        }
        throw checkoutError;
      }
      if (data?.checkoutUrl) { window.location.assign(String(data.checkoutUrl)); return; }
      if (data?.status === "pending" && data?.message) { setNotice(String(data.message)); await refresh(); return; }
      throw new Error("O Asaas não retornou um endereço de pagamento. Nenhuma cobrança foi confirmada.");
    } catch (checkoutFailure) {
      setError(checkoutFailure instanceof Error ? checkoutFailure.message : "Não foi possível preparar o checkout. Nenhuma cobrança foi confirmada.");
    } finally { setBusy(false); }
  }

  const activeSubscription = subscription && subscription.status !== "canceled";
  const currentPlan = plans.find((plan) => plan.code === subscription?.plan_code);
  return (
    <section className="billing-panel" id="assinatura">
      <div className="billing-heading">
        <div><div className="auth-kicker">CRESCIMENTO ZORVIA</div><h2><Sparkles size={19} /> Planos e assinatura</h2><p>Escolha a estrutura que acompanha a evolução de {businessName}.</p></div>
        <span className="billing-secure"><ShieldCheck size={14} /> Pagamento protegido pelo Asaas</span>
      </div>
      {loading ? <div className="billing-loading"><LoaderCircle className="spin" size={18} /> Carregando planos...</div> : <>
        {activeSubscription && <div className="billing-current">
          <div><span className="billing-current-label">SUA ASSINATURA</span><strong>{currentPlan?.name ?? subscription.plan_code}</strong><small>{statusLabels[subscription.status]} · {money(subscription.amount_cents)}/mês</small></div>
          <div className="billing-trial-date"><small>{subscription.status === "trial" ? "Avaliação até" : "Período até"}</small><strong>{new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(new Date(subscription.status === "trial" && subscription.trial_ends_at ? subscription.trial_ends_at : subscription.current_period_ends_at))}</strong></div>
        </div>}
        <div className="billing-plan-grid">
          {plans.map((plan) => <button type="button" key={plan.code} className={"billing-plan-card" + (selectedPlan === plan.code ? " selected" : "")} onClick={() => { setSelectedPlan(plan.code); setError(""); setNotice(""); }}>
            <span className="billing-plan-name">{plan.name}</span><strong>{money(plan.amount_cents)}<small>/mês</small></strong><span className="billing-plan-trial">{plan.trial_days} dias para experimentar</span>
            <span className="billing-plan-features">{Object.entries(plan.features).filter(([, enabled]) => enabled).map(([key]) => <small key={key}><Check size={13} /> {featureLabels[key] ?? key}</small>)}</span>
            <span className="billing-plan-select">{selectedPlan === plan.code ? "Plano selecionado" : "Selecionar plano"}</span>
          </button>)}
        </div>
        {activeSubscription ? <div className="billing-locked-note">Este estabelecimento já tem uma avaliação ou assinatura em andamento. A troca de plano será disponibilizada em uma etapa posterior, sem interromper o acesso atual.</div> : <>
          <div className="billing-methods"><span>FORMA DE PAGAMENTO</span>
            <button type="button" className={paymentMethod === "credit_card" ? "active" : ""} onClick={() => setPaymentMethod("credit_card")}><CreditCard size={17} /><span><strong>Cartão recorrente</strong><small>Cobrança automática mensal</small></span></button>
            <button type="button" className={paymentMethod === "boleto_pix" ? "active" : ""} onClick={() => setPaymentMethod("boleto_pix")}><ReceiptText size={17} /><span><strong>Boleto + QR Pix</strong><small>Pagamento manual a cada mês</small></span></button>
          </div>
          {paymentMethod === "boleto_pix" && <p className="billing-method-note">A recorrência será criada por boleto. O QR Pix, quando disponível, aparece no próprio boleto/fatura; no Sandbox do Asaas, o QR Pix impresso no boleto é demonstrativo e não liquida pagamentos.</p>}
          <div className="billing-actions">
            <button type="button" className="billing-trial-button" onClick={startTrial} disabled={busy}>Iniciar teste grátis de 14 dias</button>
            <button type="button" className="billing-checkout-button" onClick={beginCheckout} disabled={busy}>{busy ? <LoaderCircle className="spin" size={16} /> : <>Continuar para pagamento <ArrowRight size={16} /></>}</button>
          </div>
          <p className="billing-footnote">O teste não exige cartão. O checkout só será criado após a configuração do Sandbox; iniciar o checkout não significa pagamento aprovado.</p>
        </>}
        {error && <div className="form-alert error" role="alert">{error}</div>}
        {notice && <div className="form-alert success" role="status">{notice}</div>}
      </>}
    </section>
  );
}
