import { useEffect, useState } from "react";
import { ArrowRight, Check, CreditCard, LoaderCircle, ReceiptText, ShieldCheck, Sparkles } from "lucide-react";
import { getSupabaseClient } from "./lib/supabase";

type PlanCode = "essencial" | "profissional" | "premium";
type Plan = { code: PlanCode; name: string; amount_cents: number; trial_days: number; sort_order: number; features: Record<string, boolean> };
type Subscription = { id: string; plan_code: PlanCode; status: "trial" | "active" | "past_due" | "canceled"; amount_cents: number; trial_ends_at: string | null; current_period_ends_at: string; past_due_since: string | null; grace_period_days: number; cancel_at_period_end: boolean; cancellation_scheduled_at: string | null; pending_plan_code: PlanCode | null; pending_plan_effective_at: string | null; provider: "asaas" | "mercadopago" | "stripe" | null };
type BillingPayment = { id: string; status: string; amountCents: number; dueDate: string | null; paidAt: string | null; invoiceUrl: string | null; description: string };
type PaymentMethod = "credit_card" | "boleto_pix";
type AdminCoupon = { id: string; label: string; is_active: boolean; expires_at: string | null; max_redemptions: number | null; redemption_count: number; created_at: string };
const featureLabels: Record<string, string> = { loyalty: "Fidelidade e relacionamento", appointments: "Agenda inteligente", public_qr: "Entrada pública por QR", whatsapp_reminders: "Lembretes por WhatsApp", reactivation: "Campanhas de reativação" };
const money = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
const statusLabels = { trial: "Período de avaliação", active: "Assinatura ativa", past_due: "Pagamento pendente", canceled: "Assinatura encerrada" };
const paymentStatusLabels: Record<string, string> = { CONFIRMED: "Pago", RECEIVED: "Pago", PENDING: "Pendente", OVERDUE: "Vencido", REFUNDED: "Estornado", REFUND_REQUESTED: "Estorno solicitado", DELETED: "Cancelado", RESTORED: "Restaurado" };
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
  const [payments, setPayments] = useState<BillingPayment[]>([]);
  const [cancelConfirm, setCancelConfirm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [couponExpiresAt, setCouponExpiresAt] = useState<string | null>(null);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [adminCoupons, setAdminCoupons] = useState<AdminCoupon[]>([]);
  const [adminCouponLabel, setAdminCouponLabel] = useState("Acesso completo por 30 dias");
  const [adminCouponLimit, setAdminCouponLimit] = useState("");
  const [newAdminCouponCode, setNewAdminCouponCode] = useState("");

  async function refresh() {
    setLoading(true);
    try {
      const supabase = getSupabaseClient();
      const [planResult, subscriptionResult] = await Promise.all([
        supabase.from("subscription_plans").select("code,name,amount_cents,trial_days,sort_order,features").eq("is_active", true).order("sort_order"),
        supabase.from("business_subscriptions").select("id,plan_code,status,amount_cents,trial_ends_at,current_period_ends_at,past_due_since,grace_period_days,cancel_at_period_end,cancellation_scheduled_at,pending_plan_code,pending_plan_effective_at,provider").eq("business_id", businessId).in("status", ["trial", "active", "past_due", "canceled"]).order("created_at", { ascending: false }).limit(1),
      ]);
      if (planResult.error) throw planResult.error;
      if (subscriptionResult.error) throw subscriptionResult.error;
      const available = (planResult.data ?? []) as Plan[];
      setPlans(available);
      if (available.length && !available.some((plan) => plan.code === selectedPlan)) setSelectedPlan(available[0].code);
      const current = (subscriptionResult.data?.[0] as Subscription | undefined) ?? null;
      setSubscription(current);
      if (current) {
        setSelectedPlan(current.plan_code);
        const { data: history } = await supabase.functions.invoke("billing-manage-subscription", { body: { businessId, action: "list_payments" } });
        setPayments(Array.isArray(history?.payments) ? history.payments as BillingPayment[] : []);
      } else setPayments([]);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar os planos.");
    } finally { setLoading(false); }
  }

  useEffect(() => { void refresh(); }, [businessId, userId]);

  useEffect(() => {
    let mounted = true;
    async function checkPlatformAdmin() {
      const { data } = await getSupabaseClient().auth.getUser();
      const allowed = data.user?.app_metadata?.zorvia_admin === true;
      if (!mounted) return;
      setIsPlatformAdmin(allowed);
      if (allowed) {
        const { data: result } = await getSupabaseClient().functions.invoke("manage-full-access-coupons", { body: { action: "list" } });
        if (mounted && Array.isArray(result?.coupons)) setAdminCoupons(result.coupons as AdminCoupon[]);
      }
    }
    void checkPlatformAdmin();
    return () => { mounted = false; };
  }, [userId]);

  async function createAdminCoupon() {
    const max = adminCouponLimit.trim() ? Number(adminCouponLimit) : null;
    if (max !== null && (!Number.isInteger(max) || max < 1 || max > 10000)) {
      setError("O limite de resgates deve ser um número entre 1 e 10.000.");
      return;
    }
    setBusy(true); setError(""); setNotice(""); setNewAdminCouponCode("");
    try {
      const { data, error: createError } = await getSupabaseClient().functions.invoke("manage-full-access-coupons", {
        body: { action: "create", label: adminCouponLabel, maxRedemptions: max },
      });
      if (createError) throw createError;
      if (!data?.code) throw new Error("A administração não retornou o código gerado.");
      setNewAdminCouponCode(String(data.code));
      setNotice("Cupom criado. Copie o código agora; ele não será exibido novamente.");
      const { data: refreshed } = await getSupabaseClient().functions.invoke("manage-full-access-coupons", { body: { action: "list" } });
      if (Array.isArray(refreshed?.coupons)) setAdminCoupons(refreshed.coupons as AdminCoupon[]);
    } catch {
      setError("Não foi possível criar o cupom. Verifique se sua conta tem permissão de administração da plataforma.");
    } finally { setBusy(false); }
  }

  async function toggleAdminCoupon(coupon: AdminCoupon) {
    setBusy(true); setError(""); setNotice("");
    try {
      const { error: updateError } = await getSupabaseClient().functions.invoke("manage-full-access-coupons", {
        body: { action: "set_active", couponId: coupon.id, isActive: !coupon.is_active },
      });
      if (updateError) throw updateError;
      setAdminCoupons((current) => current.map((item) => item.id === coupon.id ? { ...item, is_active: !item.is_active } : item));
    } catch {
      setError("Não foi possível alterar o status deste cupom.");
    } finally { setBusy(false); }
  }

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

  async function manageSubscription(action: "cancel" | "reactivate" | "change_plan", planCode?: PlanCode) {
    setBusy(true); setError(""); setNotice("");
    try {
      const { data, error: actionError } = await getSupabaseClient().functions.invoke("billing-manage-subscription", { body: { businessId, action, ...(planCode ? { planCode } : {}) } });
      if (actionError) {
        const context = actionError.context as Response | undefined;
        const payload = context ? await context.clone().json().catch(() => ({})) as { code?: string; message?: string } : {};
        throw new Error(payload.message || payload.code || actionError.message);
      }
      if (action === "cancel") setNotice("Recorrência suspensa. Seu acesso permanece até o fim do período pago; seus dados e cobranças já geradas foram preservados.");
      else if (action === "reactivate") setNotice("Recorrência reativada. O próximo vencimento foi mantido após o período já pago.");
      else if (data?.mode === "immediate_upgrade") setNotice("Upgrade aplicado agora. O novo valor será usado nas próximas cobranças, sem cobrança proporcional.");
      else setNotice("Downgrade agendado para a próxima renovação. Seu plano atual permanece ativo até lá.");
      setCancelConfirm(false);
      await refresh();
    } catch (actionFailure) {
      setError(actionFailure instanceof Error ? actionFailure.message : "Não foi possível atualizar a assinatura.");
    } finally { setBusy(false); }
  }

  async function redeemCoupon() {
    const code = couponCode.trim().toUpperCase();
    if (!code) { setError("Informe o código do cupom."); return; }
    setBusy(true); setError(""); setNotice(""); setCouponExpiresAt(null);
    try {
      const { data, error: redeemError } = await getSupabaseClient().rpc("redeem_full_access_coupon", { target_business_id: businessId, target_code: code });
      if (redeemError) {
        const message = redeemError.message || "";
        if (/business_owner_or_admin_required|42501/.test(message)) throw new Error("Somente a pessoa proprietária ou administradora do estabelecimento pode resgatar o cupom.");
        if (/business_already_has_full_access|23505/.test(message)) throw new Error("Este estabelecimento já possui acesso completo temporário ativo.");
        throw new Error("Cupom inválido, expirado, desativado ou sem resgates disponíveis.");
      }
      const row = Array.isArray(data) ? data[0] : data;
      if (!row?.expires_at) throw new Error("O cupom foi processado, mas não recebemos a confirmação da validade. Atualize a página antes de tentar novamente.");
      setCouponExpiresAt(String(row.expires_at)); setCouponCode("");
      setNotice("Acesso completo ativado por 30 dias. Todos os recursos premium estão liberados; seu plano e suas cobranças não foram alterados.");
    } catch (redeemFailure) {
      setError(redeemFailure instanceof Error ? redeemFailure.message : "Não foi possível resgatar o cupom.");
    } finally { setBusy(false); }
  }
  const cancellationEnd = subscription?.status === "trial" && subscription.trial_ends_at ? subscription.trial_ends_at : subscription?.current_period_ends_at;
  const cancellationComplete = !!subscription?.cancel_at_period_end && !!cancellationEnd && new Date(cancellationEnd).getTime() <= Date.now();
  const activeSubscription = !!subscription && subscription.status !== "canceled" && !cancellationComplete;
  const currentPlan = plans.find((plan) => plan.code === subscription?.plan_code);
  const selectedPlanDetails = plans.find((plan) => plan.code === selectedPlan);
  const currentPlanDetails = plans.find((plan) => plan.code === subscription?.plan_code);
  const planChangeIsUpgrade = !!selectedPlanDetails && !!currentPlanDetails && selectedPlanDetails.sort_order > currentPlanDetails.sort_order;
  return (
    <section className="billing-panel" id="assinatura">
      <div className="billing-heading">
        <div><div className="auth-kicker">CRESCIMENTO ZORVIA</div><h2><Sparkles size={19} /> Planos e assinatura</h2><p>Escolha a estrutura que acompanha a evolução de {businessName}.</p></div>
        <span className="billing-secure"><ShieldCheck size={14} /> Pagamento protegido pelo Asaas</span>
      </div>
      {loading ? <div className="billing-loading"><LoaderCircle className="spin" size={18} /> Carregando planos...</div> : <>

        {isPlatformAdmin && <div className="billing-management-box billing-coupon-admin">
          <strong>Administração de cupons</strong>
          <p>Crie códigos de acesso completo, acompanhe os resgates e pause códigos quando necessário.</p>
          <div className="billing-taxid-field">
            <label htmlFor="coupon-admin-label">Identificação do cupom</label>
            <input id="coupon-admin-label" value={adminCouponLabel} maxLength={100} onChange={(event) => setAdminCouponLabel(event.target.value)} />
          </div>
          <div className="billing-taxid-field">
            <label htmlFor="coupon-admin-limit">Limite de resgates (opcional)</label>
            <input id="coupon-admin-limit" type="number" min="1" max="10000" inputMode="numeric" value={adminCouponLimit} onChange={(event) => setAdminCouponLimit(event.target.value)} placeholder="Sem limite" />
          </div>
          <div className="billing-actions">
            <button type="button" className="billing-checkout-button" disabled={busy} onClick={() => void createAdminCoupon()}>
              {busy ? <LoaderCircle className="spin" size={16} /> : <>Gerar cupom <Sparkles size={16} /></>}
            </button>
          </div>
          {newAdminCouponCode && <div className="billing-coupon-code"><strong>Copie agora — exibido uma única vez</strong><code>{newAdminCouponCode}</code><button type="button" className="text-action" onClick={() => { void navigator.clipboard.writeText(newAdminCouponCode); }}>Copiar código</button></div>}
          {adminCoupons.map((coupon) => <div className="billing-payment-row" key={coupon.id}>
            <div><strong>{coupon.label}</strong><small>{coupon.redemption_count} / {coupon.max_redemptions ?? "∞"} resgates · {coupon.expires_at ? "Expira em " + new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(new Date(coupon.expires_at)) : "Sem vencimento do código"}</small></div>
            <span className={"billing-payment-status " + (coupon.is_active ? "paid" : "")}>{coupon.is_active ? "Ativo" : "Pausado"}</span>
            <button type="button" className="text-action" disabled={busy} onClick={() => void toggleAdminCoupon(coupon)}>{coupon.is_active ? "Pausar" : "Ativar"}</button>
          </div>)}
        </div>}
        <div className="billing-management-box billing-coupon-box">
          <strong>Tem um cupom de acesso completo?</strong>
          <p>Resgate um código para liberar todos os recursos da ZORVIA por 30 dias, sem alterar seu plano ou suas cobranças.</p>
          <div className="billing-actions">
            <input aria-label="Código do cupom" autoComplete="off" maxLength={64} value={couponCode} onChange={(event) => setCouponCode(event.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))} placeholder="Digite seu cupom" />
            <button type="button" className="billing-checkout-button" disabled={busy || !couponCode.trim()} onClick={() => void redeemCoupon()}>
              {busy ? <LoaderCircle className="spin" size={16} /> : <>Ativar acesso <ArrowRight size={16} /></>}
            </button>
          </div>
          {couponExpiresAt && <small role="status">Acesso completo até {new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(couponExpiresAt))}.</small>}
        </div>
        {activeSubscription && <div className="billing-current">
          <div><span className="billing-current-label">SUA ASSINATURA</span><strong>{currentPlan?.name ?? subscription.plan_code}</strong><small>{subscription.cancel_at_period_end ? (cancellationComplete ? statusLabels.canceled : "Cancelamento agendado") : statusLabels[subscription.status]} · {money(subscription.amount_cents)}/mês</small></div>
          <div className="billing-trial-date"><small>{subscription.status === "trial" ? "Avaliação até" : subscription.cancel_at_period_end ? "Acesso até" : "Próxima cobrança"}</small><strong>{new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(new Date(subscription.status === "trial" && subscription.trial_ends_at ? subscription.trial_ends_at : subscription.current_period_ends_at))}</strong></div>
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
        {subscription?.pending_plan_code && <div className="billing-locked-note">Downgrade agendado: {plans.find((plan) => plan.code === subscription.pending_plan_code)?.name ?? subscription.pending_plan_code} a partir de {subscription.pending_plan_effective_at ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(new Date(subscription.pending_plan_effective_at)) : "próxima renovação"}. O plano atual permanece ativo até essa data. <button type="button" className="text-action" disabled={busy} onClick={() => void manageSubscription("change_plan", subscription.plan_code)}>Cancelar downgrade e manter plano atual</button></div>}
        <div className="billing-plan-grid">
          {plans.map((plan) => <button type="button" key={plan.code} className={"billing-plan-card" + (selectedPlan === plan.code ? " selected" : "")} onClick={() => { setSelectedPlan(plan.code); setError(""); setNotice(""); }}>
            <span className="billing-plan-name">{plan.name}</span><strong>{money(plan.amount_cents)}<small>/mês</small></strong><span className="billing-plan-trial">{plan.trial_days} dias para experimentar</span>
            <span className="billing-plan-features">{Object.entries(plan.features).filter(([, enabled]) => enabled).map(([key]) => <small key={key}><Check size={13} /> {featureLabels[key] ?? key}</small>)}</span>
            <span className="billing-plan-select">{selectedPlan === plan.code ? "Plano selecionado" : "Selecionar plano"}</span>
          </button>)}
        </div>
        {activeSubscription ? <>
          {subscription?.status !== "past_due" && !subscription?.cancel_at_period_end && selectedPlan !== subscription?.plan_code && <div className="billing-actions"><button type="button" className="billing-checkout-button" disabled={busy} onClick={() => void manageSubscription("change_plan", selectedPlan)}>{busy ? <LoaderCircle className="spin" size={16} /> : <>Confirmar {planChangeIsUpgrade ? "upgrade imediato" : "downgrade na renovação"} <ArrowRight size={16} /></>}</button></div>}
          {subscription?.cancel_at_period_end && !cancellationComplete ? <div className="billing-management-box"><strong>Cancelamento programado</strong><p>A recorrência foi suspensa no Asaas. Você continua com acesso até o fim do período pago. Nenhum dado foi apagado.</p><button type="button" className="billing-trial-button" disabled={busy} onClick={() => void manageSubscription("reactivate")}>{busy ? "Processando..." : "Reativar assinatura"}</button></div> : subscription?.cancel_at_period_end && cancellationComplete ? <div className="billing-management-box"><strong>Assinatura encerrada</strong><p>O período pago terminou. Seus dados permanecem preservados. Para voltar, escolha um plano e inicie uma nova assinatura.</p></div> : <div className="billing-management-box"><button type="button" className="billing-trial-button billing-cancel-button" disabled={busy} onClick={() => setCancelConfirm(true)}>Cancelar assinatura</button></div>}
          {cancelConfirm && <div className="billing-cancel-confirm" role="alertdialog" aria-modal="true" aria-labelledby="billing-cancel-title"><strong id="billing-cancel-title">Confirmar cancelamento?</strong><p>A recorrência será suspensa no Asaas para impedir novas cobranças. O acesso permanece até {new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(new Date(subscription!.status === "trial" && subscription!.trial_ends_at ? subscription!.trial_ends_at : subscription!.current_period_ends_at))}. Seus dados e cobranças já geradas serão preservados.</p><div className="billing-actions"><button type="button" className="billing-trial-button" onClick={() => setCancelConfirm(false)}>Voltar</button><button type="button" className="billing-checkout-button" disabled={busy} onClick={() => void manageSubscription("cancel")}>Confirmar cancelamento</button></div></div>}
        </> : <>
          <div className="billing-methods"><span>FORMA DE PAGAMENTO</span>
            <button type="button" className={paymentMethod === "credit_card" ? "active" : ""} onClick={() => setPaymentMethod("credit_card")}><CreditCard size={17} /><span><strong>Cartão recorrente</strong><small>Cobrança automática mensal</small></span></button>
            <button type="button" className={paymentMethod === "boleto_pix" ? "active" : ""} onClick={() => setPaymentMethod("boleto_pix")}><ReceiptText size={17} /><span><strong>Boleto + QR Pix</strong><small>Pagamento manual a cada mês</small></span></button>
          </div>
          {paymentMethod === "boleto_pix" && <p className="billing-method-note">A recorrência será criada por boleto. O QR Pix, quando disponível, aparece no próprio boleto/fatura; no Sandbox do Asaas, o QR Pix impresso no boleto é demonstrativo e não liquida pagamentos.</p>}
          <div className="billing-taxid-field"><label htmlFor="billing-tax-id">CPF/CNPJ do responsável financeiro</label><input id="billing-tax-id" type="text" inputMode="numeric" autoComplete="off" maxLength={18} value={formatTaxId(taxId)} onChange={(event) => { setTaxId(onlyDigits(event.target.value)); setError(""); }} placeholder="000.000.000-00 ou 00.000.000/0000-00" aria-describedby="billing-tax-id-help" /><small id="billing-tax-id-help">Usado para cadastrar o pagador no Asaas. O documento fica cifrado no banco e não aparece em registros técnicos.</small></div>
          <div className="billing-actions">
            {!subscription && <button type="button" className="billing-trial-button" onClick={startTrial} disabled={busy}>Iniciar teste grátis de 14 dias</button>}
            <button type="button" className="billing-checkout-button" onClick={beginCheckout} disabled={busy}>{busy ? <LoaderCircle className="spin" size={16} /> : <>Continuar para pagamento <ArrowRight size={16} /></>}</button>
          </div>
          <p className="billing-footnote">O teste não exige cartão. O checkout só será criado após a configuração do Sandbox; iniciar o checkout não significa pagamento aprovado.</p>
        </>}
        {subscription && <div className="billing-payment-history"><div className="billing-history-heading"><strong>Histórico de pagamentos</strong><small>Registros sincronizados com o Asaas</small></div>
          {payments.length ? payments.map((payment) => <div className="billing-payment-row" key={payment.id}><div><strong>{money(payment.amountCents)}</strong><small>{payment.description} · Vencimento {payment.dueDate ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(new Date(payment.dueDate + "T12:00:00")) : "—"}</small></div><span className={"billing-payment-status " + (["CONFIRMED","RECEIVED"].includes(payment.status) ? "paid" : "")}>{paymentStatusLabels[payment.status] ?? payment.status}</span>{payment.invoiceUrl && ["PENDING","OVERDUE"].includes(payment.status) && <a href={payment.invoiceUrl} target="_blank" rel="noreferrer" className="billing-payment-link">Regularizar <ArrowRight size={13} /></a>}</div>) : <p className="billing-history-empty">{subscription.provider === "asaas" ? "Nenhuma cobrança gerada foi localizada na assinatura externa." : "O histórico de cobranças será exibido quando houver pagamentos vinculados ao Asaas."}</p>}
        </div>}
        {error && <div className="form-alert error" role="alert">{error}</div>}
        {notice && <div className="form-alert success" role="status">{notice}</div>}
      </>}
    </section>
  );
}
