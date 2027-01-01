import { useEffect, useState } from "react";
import { ArrowRight, Check, CreditCard, LoaderCircle, ReceiptText, ShieldCheck, Sparkles } from "lucide-react";
import { getSupabaseClient } from "./lib/supabase";

type PlanCode = "essencial" | "profissional" | "premium";
type Plan = { code: PlanCode; name: string; amount_cents: number; trial_days: number; features: Record<string, boolean> };
type Subscription = { id: string; plan_code: PlanCode; status: "trial" | "active" | "past_due" | "canceled"; amount_cents: number; trial_ends_at: string | null; current_period_ends_at: string; past_due_since: string | null; grace_period_days: number };
type PaymentMethod = "credit_card" | "boleto_pix";
const featureLabels: Record<string, string> = { loyalty: "Fidelidade e relacionamento", appointments: "Agenda inteligente", public_qr: "Entrada pública por QR", whatsapp_reminders: "Lembretes por WhatsApp", reactivation: "Campanhas de reativação" };
const money = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
const statusLabels = { trial: "Período de avaliação", active: "Assinatura ativa", past_due: "Pagamento pendente", canceled: "Assinatura encerrada" };
function onlyDigits(value: string) { return value.replace(/\D/g, "").slice(0, 14); }
function isValidCpfCnpj(value: string) {
  const digits = onlyDigits(value);
  if (/^(\d)\1+$/.test(digits)) return false;
  const check = (base: string, weights: number[]) => {
    const sum = [...base].reduce((total, digit, index) => total + Number(digit) * weights[index], 0);
    const remainder = sum % 11;
    return remainder < 2 ? 0 : 11 - remainder;
  };
  if (digits.length === 11) {
    const first = check(digits.slice(0, 9), [10,9,8,7,6,5,4,3,2]);
    const second = check(digits.slice(0, 9) + first, [11,10,9,8,7,6,5,4,3,2]);
    return digits === digits.slice(0, 9) + first + second;
  }
  if (digits.length === 14) {
    const first = check(digits.slice(0, 12), [5,4,3,2,9,8,7,6,5,4,3,2]);
    const second = check(digits.slice(0, 12) + first, [6,5,4,3,2,9,8,7,6,5,4,3,2]);
    return digits === digits.slice(0, 12) + first + second;
  }
  return false;
}
function formatTaxId(value: string) {
  const digits = onlyDigits(value);
  if (digits.length <= 11) return digits.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  return digits.replace(/(\d{2})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1/$2").replace(/(\d{4})(\d{1,2})$/, "$1-$2");
}


export default function BillingPanel({ businessId, businessName, userId }: { businessId: string; businessName: string; userId: string }) {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<PlanCode>("profissional");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("credit_card");
  const [taxId, setTaxId] = useState("");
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
        supabase.from("business_subscriptions").select("id,plan_code,status,amount_cents,trial_ends_at,current_period_ends_at,past_due_since,grace_period_days").eq("business_id", businessId).in("status", ["trial", "active", "past_due"]).order("created_at", { ascending: false }).limit(1),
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
    if (!isValidCpfCnpj(taxId)) { setError("Informe um CPF ou CNPJ válido do responsável financeiro."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      const { data, error: checkoutError } = await getSupabaseClient().functions.invoke("billing-checkout", { body: { businessId, planCode: selectedPlan, paymentMethod, taxId: onlyDigits(taxId) } });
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
        {subscription?.status === "past_due" && subscription.past_due_since && (() => {
          const graceEndsAt = new Date(new Date(subscription.past_due_since).getTime() + (subscription.grace_period_days ?? 7) * 86400000);
          const blocked = graceEndsAt.getTime() <= Date.now();
          return <div className={blocked ? "form-alert error" : "form-alert success"} role="status">
            <strong>{blocked ? "Recursos premium pausados" : "Pagamento pendente — período de tolerância"}</strong>
            <p>{blocked
              ? "O acesso de leitura permanece disponível. Novas operações premium estão pausadas até a regularização. Seus dados e histórico continuam preservados."
              : `Regularize até ${new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(graceEndsAt)} para evitar a pausa temporária dos recursos premium. Seus dados permanecem preservados.`}</p>
          </div>;
        })()}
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
          <div className="billing-taxid-field"><label htmlFor="billing-tax-id">CPF/CNPJ do responsável financeiro</label><input id="billing-tax-id" type="text" inputMode="numeric" autoComplete="off" maxLength={18} value={formatTaxId(taxId)} onChange={(event) => { setTaxId(onlyDigits(event.target.value)); setError(""); }} placeholder="000.000.000-00 ou 00.000.000/0000-00" aria-describedby="billing-tax-id-help" /><small id="billing-tax-id-help">Usado para cadastrar o pagador no Asaas. O documento fica cifrado no banco e não aparece em registros técnicos.</small></div>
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
