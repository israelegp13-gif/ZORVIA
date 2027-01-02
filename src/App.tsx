import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Check, Eye, EyeOff, LoaderCircle, LogOut, ShieldCheck, Sparkles, Users, UserPlus, Search, Scissors, Plus, CalendarDays, History, Gift, RotateCcw, House, Bell, CreditCard, Settings, Menu, ChevronLeft, Send } from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import { getSupabaseClient, isSupabaseConfigured } from "./lib/supabase";
import LandingPage from "./LandingPage";
import LoyaltyPanel from "./LoyaltyPanel";
import CustomerLoyaltyPanel from "./CustomerLoyaltyPanel";
import PublicLoyaltyCard from "./PublicLoyaltyCard";
import PublicEntryPage from "./PublicEntryPage";
import DigitalEnvelopePage from "./DigitalEnvelopePage";
import FriendVoucherPage from "./FriendVoucherPage";
import DigitalEnvelopePanel from "./DigitalEnvelopePanel";
import BusinessEntryQrPanel from "./BusinessEntryQrPanel";
import BusinessShowcasePanel from "./BusinessShowcasePanel";
import PublicReviewPage from "./PublicReviewPage";
import AgendaPanel from "./AgendaPanel";
import WalkInQueuePanel from "./WalkInQueuePanel";
import NotificationsPanel from "./NotificationsPanel";
import ReminderPreparationPanel from "./ReminderPreparationPanel";
import BillingPanel from "./BillingPanel";
import PwaInstallPrompt from "./PwaInstallPrompt";
import DashboardHome from "./DashboardHome";

type AuthMode = "login" | "signup" | "forgot" | "update-password";
type Business = { id: string; name: string; slug: string; segment: string | null; onboarding_step?: number };

function formatMoneyInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 12);
  if (!digits) return "";
  return new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(digits) / 100);
}

function formatMoneyValue(value: number): string {
  return new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

function getFriendlyError(error: unknown): string {
  const message = error instanceof Error ? error.message : "Não foi possível concluir a solicitação.";
  if (/invalid login credentials/i.test(message)) return "E-mail ou senha incorretos.";
  if (/email not confirmed/i.test(message)) return "Confirme seu e-mail pelo link enviado antes de entrar.";
  if (/user already registered/i.test(message)) return "Este e-mail já possui uma conta. Entre ou recupere sua senha.";
  if (/password should be at least/i.test(message)) return "Use uma senha com pelo menos 6 caracteres.";
  if (/permission denied for (table|schema)|not have permission/i.test(message)) return "Sua conta foi autenticada, mas a estrutura de acesso ao estabelecimento ainda aguarda a publicação da migration da Etapa 1. Seus dados de acesso foram preservados.";
  if (/rate limit/i.test(message)) return "Muitas tentativas em pouco tempo. Aguarde alguns minutos.";
  return message;
}

function AuthScreen({ onAuthenticated }: { onAuthenticated: (session: Session) => void }) {
  const requestedMode = new URLSearchParams(window.location.search).get("mode");
  const [mode, setMode] = useState<AuthMode>(requestedMode === "signup" ? "signup" : "login");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [showEmailForm, setShowEmailForm] = useState(requestedMode === "signup");
  const [lastAccessMethod, setLastAccessMethod] = useState<"google" | "email" | "">("");

  useEffect(() => {
    const rememberedMethod = window.localStorage.getItem("zorvia:last-access-method");
    const rememberedEmail = window.localStorage.getItem("zorvia:last-access-email");
    if (rememberedMethod === "google" || rememberedMethod === "email") {
      setLastAccessMethod(rememberedMethod);
    } else if (rememberedEmail) {
      setLastAccessMethod("email");
    }
  }, []);

  useEffect(() => {
    if (window.location.hash.includes("type=recovery")) setMode("update-password");
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (!isSupabaseConfigured) {
      setError("A conexão com o Supabase ainda não foi configurada neste ambiente.");
      return;
    }
    if (mode === "update-password" && password !== confirmPassword) {
      setError("As senhas não coincidem.");
      return;
    }
    setBusy(true);
    try {
      const supabase = getSupabaseClient();
      if (mode === "signup") {
        const { data, error: authError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: name.trim() },
            emailRedirectTo: `${window.location.origin}/app`,
          },
        });
        if (authError) throw authError;
        if (data.session) onAuthenticated(data.session);
        else setMessage("Conta criada. Enviamos um link de confirmação para seu e-mail. Confirme para acessar a ZORVIA.");
      } else if (mode === "login") {
        const { data, error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (authError) throw authError;
        if (data.session) {
          window.localStorage.setItem("zorvia:last-access-email", email.trim());
          window.localStorage.setItem("zorvia:last-access-method", "email");
          onAuthenticated(data.session);
        }
      } else if (mode === "forgot") {
        const { error: authError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/app`,
        });
        if (authError) throw authError;
        setMessage("Se houver uma conta para este e-mail, enviaremos um link para redefinir a senha.");
      } else {
        const { error: authError } = await supabase.auth.updateUser({ password });
        if (authError) throw authError;
        window.history.replaceState({}, document.title, window.location.pathname);
        setMode("login");
        setPassword("");
        setConfirmPassword("");
        setMessage("Senha atualizada. Entre com sua nova senha.");
      }
    } catch (submitError) {
      setError(getFriendlyError(submitError));
    } finally {
      setBusy(false);
    }
  }

  async function signInWithGoogle() {
    setError("");
    setMessage("");
    if (!isSupabaseConfigured) {
      setError("A conexão com o Supabase ainda não foi configurada neste ambiente.");
      return;
    }
    setBusy(true);
    try {
      window.localStorage.setItem("zorvia:last-access-method", "google");
      const { error: authError } = await getSupabaseClient().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/app` },
      });
      if (authError) throw authError;
    } catch (signInError) {
      window.localStorage.removeItem("zorvia:last-access-method");
      setError(getFriendlyError(signInError));
      setBusy(false);
    }
  }

  const title = mode === "signup" ? "Seu próximo capítulo começa aqui." : mode === "forgot" ? "Vamos recuperar seu acesso." : mode === "update-password" ? "Crie uma nova senha." : "Bem-vindo de volta.";
  const subtitle = mode === "signup" ? "Crie sua conta para começar a configurar o perfil do seu negócio na ZORVIA." : mode === "forgot" ? "Informe seu e-mail para receber um link seguro de recuperação." : mode === "update-password" ? "Escolha uma senha segura para continuar." : "Acesse sua área de negócio e continue de onde parou.";

  return (
    <main className="auth-shell auth-shell-v2">
      <section className="auth-brand-panel auth-brand-panel-v2" aria-label="Identidade ZORVIA">
        <a className="wordmark" href="/" aria-label="ZORVIA início">ZORVIA<span>.</span></a>
        <div className="auth-brand-art" aria-hidden="true"><div className="auth-art-orbit auth-art-orbit-one" /><div className="auth-art-orbit auth-art-orbit-two" /><div className="auth-art-orbit auth-art-orbit-three" /><div className="auth-art-core"><span>Z</span></div><i className="auth-art-point auth-art-point-one" /><i className="auth-art-point auth-art-point-two" /></div>
        <div className="auth-brand-copy auth-brand-copy-v2">
          <div className="eyebrow"><Sparkles size={14} /> INTELIGÊNCIA QUE IMPULSIONA NEGÓCIOS</div>
          <h1>Seu negócio evolui quando cada conexão <span>continua.</span></h1>
          <p>Clientes, experiências e oportunidades de retorno em um só lugar.</p>
        </div>
        <div className="auth-trust"><ShieldCheck size={16} /> Um espaço seguro para o seu negócio.</div>
      </section>
      <section className="auth-form-panel auth-form-panel-v2">
        <div className="auth-form-wrap auth-form-wrap-v2">
          <div className="mobile-wordmark wordmark">ZORVIA<span>.</span></div>
          <div className="auth-kicker">ACESSO À ZORVIA</div>
          <h2>{title}</h2>
          <p className="auth-subtitle">{mode === "login" ? "Entre para continuar de onde seu negócio parou." : subtitle}</p>
          {mode === "login" && !showEmailForm ? (
            <div className="auth-methods">
              <button className="auth-method-google" type="button" onClick={signInWithGoogle} disabled={busy}>
                <span className="auth-google-mark" aria-hidden="true"><svg viewBox="0 0 48 48"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.8 6.1-15Z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5.1c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3A20 20 0 0 0 24 44Z"/><path fill="#FBBC05" d="M12.6 27.6a12 12 0 0 1 0-7.2v-5.3H5.8a20 20 0 0 0 0 17.8l6.8-5.3Z"/><path fill="#EA4335" d="M24 11.9c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 5.8 29.5 4 24 4A20 20 0 0 0 5.8 15.1l6.8 5.3c1.6-4.9 6.1-8.5 11.4-8.5Z"/></svg></span>
                <span className="auth-method-copy"><strong>Continuar com Google</strong><small>Acesse com sua conta Google</small></span>
                {lastAccessMethod === "google" && <span className="auth-last-access">ÚLTIMO ACESSO</span>}
                <ArrowRight size={18} className="auth-method-arrow" />
              </button>
              <button className="auth-method-secondary" type="button" onClick={() => setShowEmailForm(true)}>
                <span className="auth-method-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4.5 7 7.5 6 7.5-6"/></svg></span>
                <span className="auth-method-copy"><strong>Continuar com e-mail</strong><small>Acesse com seu e-mail e senha</small></span>
                {lastAccessMethod === "email" && <span className="auth-last-access">ÚLTIMO ACESSO</span>}
                <ArrowRight size={18} className="auth-method-arrow" />
              </button>
              <p className="auth-method-note">Acesso simples e seguro ao seu espaço de negócio.</p>
              {error && <div className="form-alert error" role="alert">{error}</div>}
            </div>
          ) : (
            <form className="auth-form auth-form-v2" onSubmit={submit}>
              {mode === "signup" && <label>Seu nome<input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Como podemos chamar você?" required /></label>}
              {mode !== "update-password" && <label>E-mail<input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@seudominio.com" required /></label>}
              {mode !== "forgot" && <label>{mode === "update-password" ? "Nova senha" : "Senha"}<span className="password-field"><input type={showPassword ? "text" : "password"} autoComplete={mode === "signup" || mode === "update-password" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Mínimo de 6 caracteres" minLength={6} required /><button className="password-toggle" type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></span></label>}
              {mode === "update-password" && <label>Confirme a nova senha<input type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} minLength={6} required /></label>}
              {mode === "login" && <button className="forgot-link" type="button" onClick={() => { setMode("forgot"); setError(""); setMessage(""); }}>Esqueci minha senha</button>}
              {error && <div className="form-alert error" role="alert">{error}</div>}
              {message && <div className="form-alert success" role="status">{message}</div>}
              <button className="auth-submit" type="submit" disabled={busy}>{busy ? <><LoaderCircle className="spin" size={17} /> Aguarde...</> : <>{mode === "signup" ? "Criar minha conta" : mode === "forgot" ? "Enviar link de recuperação" : mode === "update-password" ? "Salvar nova senha" : "Entrar na ZORVIA"} <ArrowRight size={17} /></>}</button>
              {mode === "login" && <button className="auth-back-method" type="button" onClick={() => { setShowEmailForm(false); setError(""); setMessage(""); }}>Voltar às opções de acesso</button>}
            </form>
          )}
          <div className="auth-switch">
            {mode === "login" ? <>Ainda não tem uma conta? <button type="button" onClick={() => { setMode("signup"); setShowEmailForm(true); setError(""); setMessage(""); }}>Comece agora</button></> : mode === "signup" ? <>Já tem uma conta? <button type="button" onClick={() => { setMode("login"); setShowEmailForm(false); setError(""); setMessage(""); }}>Entrar</button></> : <button type="button" onClick={() => { setMode("login"); setShowEmailForm(false); setError(""); setMessage(""); }}>Voltar para entrar</button>}
          </div>
          <nav className="auth-footer-links" aria-label="Links legais"><a href="/privacidade">Privacidade</a><span>·</span><a href="/termos">Termos</a></nav>
        </div>
      </section>
    </main>
  );
}

function BusinessSetup({ session, onCreated, onSignOut }: { session: Session; onCreated: (business: Business) => void; onSignOut: () => void }) {
  const [name, setName] = useState("");
  const [segment, setSegment] = useState("salao");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function createBusiness(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const supabase = getSupabaseClient();
      const slugBase = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const slug = `${slugBase || "negocio"}-${crypto.randomUUID().slice(0, 6)}`;
      const { data, error: rpcError } = await supabase.rpc("create_business_with_owner", {
        p_name: name.trim(),
        p_slug: slug,
        p_segment: segment,
      });
      if (rpcError) throw rpcError;
      const { data: business, error: readError } = await supabase.from("businesses").select("id,name,slug,segment").eq("id", data).single();
      if (readError) throw readError;
      onCreated(business);
    } catch (createError) {
      const message = createError instanceof Error ? createError.message : "Não foi possível criar o estabelecimento.";
      if (/create_business_with_owner|function.*does not exist|schema cache/i.test(message)) {
        setError("A estrutura de onboarding ainda está aguardando a aplicação da migration aprovada. Sua conta foi criada e está segura; você poderá concluir esta etapa assim que a estrutura for publicada.");
      } else {
        setError(getFriendlyError(createError));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="workspace-shell">
      <header className="workspace-topbar"><a className="wordmark" href="/">ZORVIA<span>.</span></a><button className="logout-button" onClick={onSignOut}><LogOut size={16} /> Sair</button></header>
      <section className="setup-card">
        <div className="setup-icon"><Sparkles size={23} /></div>
        <div className="auth-kicker">ETAPA 01 • SEU NEGÓCIO</div>
        <h1>Vamos preparar seu espaço.</h1>
        <p>Conte um pouco sobre seu negócio. Este será o ponto de partida da sua operação na ZORVIA.</p>
        <form className="auth-form" onSubmit={createBusiness}>
          <label>Nome do estabelecimento<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Studio Bella" required minLength={2} /></label>
          <label>Tipo de negócio<select value={segment} onChange={(e) => setSegment(e.target.value)}><option value="salao">Salão de beleza</option><option value="unhas">Estúdio de unhas</option><option value="estetica">Clínica de estética</option><option value="cabeleireiro">Cabeleireiro(a)</option><option value="outro">Outro negócio de beleza</option></select></label>
          {error && <div className="form-alert error" role="alert">{error}</div>}
          {notice && <div className="form-alert success" role="status">{notice}</div>}
          <button className="auth-submit" type="submit" disabled={busy}>{busy ? <><LoaderCircle className="spin" size={17} /> Criando...</> : <>Criar meu estabelecimento <ArrowRight size={17} /></>}</button>
        </form>
        <p className="setup-email">Conta conectada: {session.user.email}</p>
      </section>
    </main>
  );
}

type ServiceDraft = { name: string; duration_minutes: number; price: string };
type ProfessionalDraft = { display_name: string; phone: string; email: string };
type BusinessHourDraft = { day_of_week: number; opens_at: string | null; closes_at: string | null; is_closed: boolean };
const weekDays = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];


type CustomerRecord = { id: string; full_name: string; email: string | null; phone: string | null; notes: string | null; communication_consent: boolean; created_at: string };
type VisitRecord = { id: string; service_name: string; professional_name: string | null; occurred_at: string; amount: number | string | null; notes: string | null; payment_status: "pending" | "paid"; paid_at: string | null; reversed_at?: string | null; reversal_reason?: string | null };
type ServiceOption = { id: string; name: string; price: number | string };
type ProfessionalOption = { id: string; display_name: string };

function BusinessSwitcher({ businesses, business, onChange }: { businesses: Business[]; business: Business; onChange: (business: Business) => void }) {
  return (
    <label className="business-switcher">
      <span>Estabelecimento atual</span>
      <select aria-label="Selecionar estabelecimento" value={business.id} onChange={(event) => {
        const selected = businesses.find((item) => item.id === event.target.value);
        if (selected) onChange(selected);
      }}>
        {businesses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
  );
}

function CountUp({ value }: { value: number }) {
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion || value <= 0) { setDisplay(value); return; }
    let frame = 0;
    let start = 0;
    const duration = 720;
    const tick = (now: number) => {
      if (!start) start = now;
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(value * eased));
      if (progress < 1) frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [value]);
  return <>{new Intl.NumberFormat("pt-BR").format(display)}</>;
}

function CustomerDashboard({ session, business, businesses, onBusinessChange, onSignOut }: { session: Session; business: Business; businesses: Business[]; onBusinessChange: (business: Business) => void; onSignOut: () => void }) {
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [serviceCount, setServiceCount] = useState(0);
  const [professionalCount, setProfessionalCount] = useState(0);
  const [services, setServices] = useState<ServiceOption[]>([]);
  const [professionals, setProfessionals] = useState<ProfessionalOption[]>([]);
  const [visits, setVisits] = useState<VisitRecord[]>([]);
  const [loyaltyRefreshKey, setLoyaltyRefreshKey] = useState(0);
  const [visitsLoading, setVisitsLoading] = useState(false);
  const [visitBusy, setVisitBusy] = useState(false);
  const [reversalTarget, setReversalTarget] = useState<VisitRecord | null>(null);
  const [reversalReason, setReversalReason] = useState("");
  const [visitServiceId, setVisitServiceId] = useState("");
  const [visitProfessionalId, setVisitProfessionalId] = useState("");
  const [visitOccurredAt, setVisitOccurredAt] = useState(() => {
    const now = new Date();
    const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
  });
  const [visitAmount, setVisitAmount] = useState("");
  const [visitPaymentStatus, setVisitPaymentStatus] = useState<"pending" | "paid">("pending");
  const [visitNotes, setVisitNotes] = useState("");
  const [query, setQuery] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerRecord | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editConsent, setEditConsent] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [activeSection, setActiveSection] = useState<"home" | "agenda" | "customers" | "loyalty" | "more">("home");
  const [moreSection, setMoreSection] = useState<"menu" | "digital" | "notifications" | "billing" | "settings">("menu");
  const [completionStamp, setCompletionStamp] = useState(0);
  const [businessMenuOpen, setBusinessMenuOpen] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadDashboard() {
      const supabase = getSupabaseClient();
      const [customerResult, serviceResult, professionalResult, serviceOptionsResult, professionalOptionsResult] = await Promise.all([
        supabase.from("customers").select("id,full_name,email,phone,notes,communication_consent,created_at").eq("business_id", business.id).order("created_at", { ascending: false }),
        supabase.from("services").select("id", { count: "exact", head: true }).eq("business_id", business.id).eq("is_active", true),
        supabase.from("professionals").select("id", { count: "exact", head: true }).eq("business_id", business.id).eq("is_active", true),
        supabase.from("services").select("id,name,price").eq("business_id", business.id).eq("is_active", true).order("name"),
        supabase.from("professionals").select("id,display_name").eq("business_id", business.id).eq("is_active", true).order("display_name"),
      ]);
      if (customerResult.error) throw customerResult.error;
      if (serviceResult.error) throw serviceResult.error;
      if (professionalResult.error) throw professionalResult.error;
      if (serviceOptionsResult.error) throw serviceOptionsResult.error;
      if (professionalOptionsResult.error) throw professionalOptionsResult.error;
      if (!active) return;
      setCustomers(customerResult.data ?? []);
      setServiceCount(serviceResult.count ?? 0);
      setProfessionalCount(professionalResult.count ?? 0);
      setServices(serviceOptionsResult.data ?? []);
      setProfessionals(professionalOptionsResult.data ?? []);
    }
    void loadDashboard().catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar o painel.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [business.id]);

  async function createCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const { data, error: insertError } = await getSupabaseClient().from("customers").insert({
        business_id: business.id, full_name: name.trim(), email: email.trim() || null,
        phone: phone.trim() || null, notes: notes.trim() || null, communication_consent: consent,
      }).select("id,full_name,email,phone,notes,communication_consent,created_at").single();
      if (insertError) throw insertError;
      setCustomers((items) => [data, ...items]);
      setName(""); setEmail(""); setPhone(""); setNotes(""); setConsent(false); setShowForm(false);
      setNotice("Cliente cadastrada com sucesso.");
    } catch (insertError) {
      setError(insertError instanceof Error ? insertError.message : "Não foi possível cadastrar a cliente.");
    } finally { setBusy(false); }
  }

  function openCustomerProfile(customer: CustomerRecord) {
    setSelectedCustomer(customer);
    setEditName(customer.full_name);
    setEditEmail(customer.email ?? "");
    setEditPhone(customer.phone ?? "");
    setEditNotes(customer.notes ?? "");
    setEditConsent(customer.communication_consent);
    setError("");
    setNotice("");
    setVisits([]);
    setVisitServiceId("");
    setVisitProfessionalId("");
    setVisitAmount("");
    setVisitPaymentStatus("pending");
    setVisitNotes("");
    const now = new Date();
    setVisitOccurredAt(new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16));
  }

  useEffect(() => {
    if (!selectedCustomer) return;
    const customerId = selectedCustomer.id;
    let active = true;
    async function loadVisits() {
      setVisitsLoading(true);
      try {
        const { data, error: visitsError } = await getSupabaseClient()
          .from("customer_visits")
          .select("id,service_name,professional_name,occurred_at,amount,notes,payment_status,paid_at,reversed_at,reversal_reason")
          .eq("business_id", business.id)
          .eq("customer_id", customerId)
          .order("occurred_at", { ascending: false });
        if (visitsError) throw visitsError;
        if (active) setVisits(data ?? []);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar o histórico.");
      } finally {
        if (active) setVisitsLoading(false);
      }
    }
    void loadVisits();
    return () => { active = false; };
  }, [business.id, selectedCustomer?.id, loyaltyRefreshKey]);

  async function createVisit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedCustomer) return;
    setVisitBusy(true); setError(""); setNotice("");
    try {
      const normalizedAmount = visitAmount.trim().replace(/\./g, "").replace(",", ".");
      const parsedAmount = normalizedAmount ? Number(normalizedAmount) : null;
      if (parsedAmount !== null && (!Number.isFinite(parsedAmount) || parsedAmount < 0 || parsedAmount > 99999999.99 || !/^\d+(\.\d{1,2})?$/.test(normalizedAmount))) {
        throw new Error("Informe um valor válido, sem sinal negativo e com até duas casas decimais.");
      }
      const service = services.find((item) => item.id === visitServiceId);
      const professional = professionals.find((item) => item.id === visitProfessionalId);
      const { data, error: visitError } = await getSupabaseClient()
        .from("customer_visits")
        .insert({
          business_id: business.id,
          customer_id: selectedCustomer.id,
          service_name: service?.name ?? "Serviço não especificado",
          professional_name: professional?.display_name ?? null,
          occurred_at: new Date(visitOccurredAt).toISOString(),
          amount: parsedAmount,
          payment_status: visitPaymentStatus,
          notes: visitNotes.trim() || null,
          created_by: session.user.id,
        })
        .select("id,service_name,professional_name,occurred_at,amount,notes,payment_status,paid_at")
        .single();
      if (visitError) throw visitError;
      const { data: loyaltyResult, error: loyaltyError } = await getSupabaseClient().rpc("record_loyalty_visit", { p_visit_id: data.id });
      setLoyaltyRefreshKey((value) => value + 1);
      setVisits((items) => [data, ...items].sort((a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime()));
      setVisitServiceId(""); setVisitProfessionalId(""); setVisitAmount(""); setVisitPaymentStatus("pending"); setVisitNotes("");
      setNotice(loyaltyError ? "Atendimento salvo no histórico. A atualização da fidelidade precisa ser verificada." : loyaltyResult?.status === "recorded" ? "Atendimento registrado e progresso de fidelidade atualizado." : "Atendimento registrado no histórico.");
    } catch (visitError) {
      setError(visitError instanceof Error ? visitError.message : "Não foi possível registrar o atendimento.");
    } finally { setVisitBusy(false); }
  }

  async function updateVisitPaymentStatus(visit: VisitRecord) {
    if (visitBusy || visit.reversed_at) return;
    setVisitBusy(true); setError(""); setNotice("");
    const nextStatus = visit.payment_status === "paid" ? "pending" : "paid";
    try {
      const { data, error: paymentError } = await getSupabaseClient().rpc("set_customer_visit_payment_status", {
        p_business_id: business.id,
        p_visit_id: visit.id,
        p_payment_status: nextStatus,
      });
      if (paymentError) throw paymentError;
      if (!data) throw new Error("Não foi possível confirmar o estado do pagamento.");
      const result = data;
      setVisits((items) => items.map((item) => item.id === visit.id ? { ...item, payment_status: result.payment_status, paid_at: result.paid_at } : item));
      setNotice(result.payment_status === "paid" ? "Pagamento confirmado. A receita recebida foi atualizada." : "Pagamento voltou para pendente. A receita recebida foi recalculada.");
    } catch (paymentError) {
      setError(paymentError instanceof Error ? paymentError.message : "Não foi possível atualizar o pagamento.");
    } finally { setVisitBusy(false); }
  }

  function openReversalDialog(visit: VisitRecord) {
    if (visitBusy || visit.reversed_at) return;
    setError(""); setNotice(""); setReversalReason(""); setReversalTarget(visit);
  }

  async function confirmVisitReversal() {
    const visit = reversalTarget;
    const reason = reversalReason.trim();
    if (!visit || !selectedCustomer || visit.reversed_at || visitBusy) return;
    if (reason.length < 3) { setError("Informe um motivo com pelo menos 3 caracteres."); return; }
    setVisitBusy(true); setError(""); setNotice("");
    try {
      const { data, error: reversalError } = await getSupabaseClient().rpc("reverse_customer_visit", { p_visit_id: visit.id, p_reason: reason });
      if (reversalError) throw reversalError;
      setNotice(data?.status === "already_reversed" ? "Este atendimento já havia sido estornado." : "Atendimento estornado. O histórico foi preservado e a fidelidade foi atualizada.");
      setVisits((items) => items.map((item) => item.id === visit.id ? { ...item, reversed_at: data?.reversed_at ?? new Date().toISOString(), reversal_reason: reason } : item));
      setLoyaltyRefreshKey((value) => value + 1); setReversalTarget(null); setReversalReason("");
    } catch (reversalError) {
      const message = reversalError instanceof Error ? reversalError.message : "Não foi possível estornar o atendimento.";
      if (/loyalty_reversal_blocked_reward_already_redeemed/.test(message)) setError("Estorno bloqueado: este atendimento afetaria um benefício que já foi resgatado. Nenhuma alteração foi aplicada.");
      else if (/customer_visit_reversal_manager_required|loyalty_manager_required/.test(message)) setError("Somente a proprietária, administradora ou gerente pode estornar atendimentos.");
      else setError(message);
    } finally { setVisitBusy(false); }
  }

  async function updateCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedCustomer) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const { data, error: updateError } = await getSupabaseClient()
        .from("customers")
        .update({
          full_name: editName.trim(),
          email: editEmail.trim() || null,
          phone: editPhone.trim() || null,
          notes: editNotes.trim() || null,
          communication_consent: editConsent,
        })
        .eq("id", selectedCustomer.id)
        .eq("business_id", business.id)
        .select("id,full_name,email,phone,notes,communication_consent,created_at")
        .single();
      if (updateError) throw updateError;
      setCustomers((items) => items.map((item) => item.id === data.id ? data : item));
      setSelectedCustomer(null);
      setNotice("Dados da cliente atualizados com sucesso.");
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Não foi possível atualizar a cliente.");
    } finally { setBusy(false); }
  }

  const term = query.trim().toLocaleLowerCase("pt-BR");
  const filtered = customers.filter((item) => item.full_name.toLocaleLowerCase("pt-BR").includes(term) || (item.phone ?? "").toLowerCase().includes(term) || (item.email ?? "").toLocaleLowerCase("pt-BR").includes(term));


  return (
    <main className="dashboard-shell">
      <header className="dashboard-topbar">
        <a className="wordmark" href="/" aria-label="ZORVIA início">ZORVIA<span>.</span></a>
        <div className="dashboard-account">
          <button type="button" className="business-account-trigger mobile-business-trigger" onClick={() => setBusinessMenuOpen(true)} aria-haspopup="dialog" aria-expanded={businessMenuOpen}>
            <span className="business-account-avatar">{business.name.trim().slice(0,1).toLocaleUpperCase("pt-BR")}</span><span className="business-account-name">{business.name}</span><ChevronLeft className="business-account-chevron" size={15}/>
          </button>
          <span className="account-email">{session.user.email}</span>
          <PwaInstallPrompt />
          <button className="logout-button" onClick={onSignOut} aria-label="Sair"><LogOut size={16} /><span>Sair</span></button>
        </div>
      </header>
      {businessMenuOpen && <div className="business-sheet-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setBusinessMenuOpen(false); }}>
        <section className="business-sheet" role="dialog" aria-modal="true" aria-labelledby="business-sheet-title">
          <div className="business-sheet-heading"><div><span className="auth-kicker">ESPAÇO DE TRABALHO</span><h2 id="business-sheet-title">Seu estabelecimento</h2></div><button type="button" className="form-close" onClick={() => setBusinessMenuOpen(false)} aria-label="Fechar">×</button></div>
          <div className="business-sheet-current"><span className="business-account-avatar">{business.name.trim().slice(0,1).toLocaleUpperCase("pt-BR")}</span><div><strong>{business.name}</strong><small>{session.user.email}</small></div></div>
          {businesses.length > 1 && <BusinessSwitcher businesses={businesses} business={business} onChange={(next) => { onBusinessChange(next); setBusinessMenuOpen(false); }}/>}
          <button type="button" className="business-sheet-action" onClick={() => { setActiveSection("more"); setMoreSection("settings"); setBusinessMenuOpen(false); }}><Settings size={17}/> Configurações do estabelecimento <ArrowRight size={16}/></button>
          <button type="button" className="business-sheet-action signout" onClick={onSignOut}><LogOut size={17}/> Sair da ZORVIA</button>
        </section>
      </div>}
      <div className="dashboard-layout">
        <aside className="dashboard-sidebar" aria-label="Navegação principal">
          <button type="button" className="business-account-trigger sidebar-business-trigger" onClick={() => setBusinessMenuOpen(true)} aria-haspopup="dialog" aria-expanded={businessMenuOpen}><span className="business-account-avatar">{business.name.trim().slice(0,1).toLocaleUpperCase("pt-BR")}</span><span className="business-account-copy"><strong>{business.name}</strong><small>Estabelecimento ativo</small></span><ChevronLeft className="business-account-chevron" size={15}/></button>
          <div className="sidebar-label">ESPAÇO DE TRABALHO</div>
          <button type="button" className={activeSection === "home" ? "sidebar-link active" : "sidebar-link"} onClick={() => setActiveSection("home")}><House size={17} /> Início</button>
          <button type="button" className={activeSection === "agenda" ? "sidebar-link active" : "sidebar-link"} onClick={() => setActiveSection("agenda")}><CalendarDays size={17} /> Agenda</button>
          <button type="button" className={activeSection === "customers" ? "sidebar-link active" : "sidebar-link"} onClick={() => setActiveSection("customers")}><Users size={17} /> Clientes <span>{customers.length}</span></button>
          <button type="button" className={activeSection === "loyalty" ? "sidebar-link active" : "sidebar-link"} onClick={() => setActiveSection("loyalty")}><Gift size={17} /> Fidelidade</button>
          <div className="sidebar-divider" /><div className="sidebar-label">OPERAÇÃO</div>
          <div className="sidebar-static"><Scissors size={17} /> Serviços <span>{serviceCount}</span></div>
          <div className="sidebar-static"><Users size={17} /> Equipe <span>{professionalCount}</span></div>
          <button type="button" className={activeSection === "more" ? "sidebar-link active" : "sidebar-link"} onClick={() => { setActiveSection("more"); setMoreSection("menu"); }}><Menu size={17} /> Mais</button>
          <div className="sidebar-foot"><span className="sidebar-status" /> Ambiente conectado</div>
        </aside>
        <section className="dashboard-content">
          {activeSection === "home" && <section className="dashboard-view dashboard-home-view">
            <DashboardHome
              businessId={business.id}
              businessName={business.name}
              userName={session.user.user_metadata?.full_name || session.user.email?.split("@")[0] || "Olá"}
              onOpenAgenda={() => setActiveSection("agenda")}
              onOpenQueue={() => document.getElementById("walk-in-queue")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" })}
              onOpenNotifications={() => { setActiveSection("more"); setMoreSection("notifications"); }}
              onOpenShowcase={() => { setActiveSection("more"); setMoreSection("settings"); }}
              onOpenDigital={() => { setActiveSection("more"); setMoreSection("digital"); }}
            />
            {error && <div className="form-alert error" role="alert">{error}</div>}{notice && <div className="form-alert success" role="status">{notice}</div>}
            <div id="walk-in-queue"><WalkInQueuePanel businessId={business.id} userId={session.user.id} /></div>
            <ReminderPreparationPanel businessId={business.id} />
          </section>}
          {activeSection === "agenda" && <section className="dashboard-view"><div className="dashboard-view-heading"><div><div className="auth-kicker">ROTINA DO ESTABELECIMENTO</div><h1>Agenda</h1><p>Organize horários, atendimentos e disponibilidade da equipe.</p></div></div><AgendaPanel businessId={business.id} userId={session.user.id} onCompleted={() => { setLoyaltyRefreshKey((value) => value + 1); setCompletionStamp(Date.now()); window.setTimeout(() => setCompletionStamp(0), 1500); }} /></section>}
          {activeSection === "customers" && <section className="dashboard-view"><div className="dashboard-view-heading"><div><div className="auth-kicker">RELACIONAMENTO</div><h1>Clientes</h1><p>Consulte sua base e acompanhe o histórico de cada cliente.</p></div><button className="dashboard-primary" onClick={() => { setShowForm((value) => !value); setError(""); }}><UserPlus size={17} /> Nova cliente</button></div>
            {error && <div className="form-alert error" role="alert">{error}</div>}{notice && <div className="form-alert success" role="status">{notice}</div>}
                      {showForm && <form className="customer-form" onSubmit={createCustomer}>
            <div className="customer-form-heading"><div><h2>Adicionar cliente</h2><p>Cadastre apenas as informações necessárias para o relacionamento.</p></div><button type="button" className="form-close" onClick={() => setShowForm(false)} aria-label="Fechar">×</button></div>
            <div className="customer-fields">
              <label>Nome completo<input value={name} onChange={(event) => setName(event.target.value)} placeholder="Nome da cliente" required maxLength={120} /></label>
              <label>Telefone<input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="(00) 00000-0000" maxLength={30} /></label>
              <label>E-mail<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="cliente@email.com" maxLength={255} /></label>
              <label className="customer-notes">Observações<textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Informações úteis para o atendimento" maxLength={1000} /></label>
            </div>
            <label className="consent-check"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /> A cliente autorizou receber comunicações deste estabelecimento.</label>
            <p className="consent-hint">O consentimento começa desativado. Marque somente após obter autorização explícita; cadastro não significa autorização para marketing.</p>
            <button className="dashboard-primary" type="submit" disabled={busy}>{busy ? <><LoaderCircle className="spin" size={16} /> Salvando...</> : <><Plus size={17} /> Salvar cliente</>}</button>
          </form>}
                      <section className="customers-panel" id="clientes"><div className="customers-heading"><div><h2>Suas clientes</h2><p>Uma base organizada é o primeiro passo para um relacionamento contínuo.</p></div><div className="customer-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nome, telefone ou e-mail" aria-label="Buscar clientes" /></div></div>
            {loading ? <div className="dashboard-empty">Carregando sua base de clientes...</div> : filtered.length ? <div className="customer-list">{filtered.map((customer) => <article className="customer-row" key={customer.id}><div className="customer-avatar">{customer.full_name.trim().charAt(0).toLocaleUpperCase("pt-BR")}</div><div className="customer-main"><strong>{customer.full_name}</strong><span>{[customer.phone, customer.email].filter(Boolean).join(" • ") || "Sem contato informado"}</span>{customer.notes && <small>{customer.notes}</small>}</div><span className={customer.communication_consent ? "consent-status allowed" : "consent-status"}>{customer.communication_consent ? "Comunicação autorizada" : "Sem autorização"}</span><button type="button" className="customer-open" onClick={() => openCustomerProfile(customer)}>Ver perfil <ArrowRight size={13} /></button></article>)}</div> : <div className="dashboard-empty"><div className="empty-icon"><Users size={22} /></div><strong>{term ? "Nenhuma cliente encontrada" : "Sua base começa aqui."}</strong><p>{term ? "Tente buscar por outro nome ou contato." : "Cadastre sua primeira cliente para começar a construir o histórico de relacionamento."}</p>{!term && <button className="dashboard-secondary" onClick={() => setShowForm(true)}><UserPlus size={16} /> Cadastrar primeira cliente</button>}</div>}
          </section>
          </section>}
          {activeSection === "loyalty" && <section className="dashboard-view"><div className="dashboard-view-heading"><div><div className="auth-kicker">RELACIONAMENTO CONTÍNUO</div><h1>Fidelidade</h1><p>Configure o programa e acompanhe a evolução das clientes.</p></div></div><LoyaltyPanel businessId={business.id} /></section>}
          {activeSection === "more" && <section className="dashboard-view more-view">
            {moreSection === "menu" ? <>
              <div className="dashboard-view-heading"><div><div className="auth-kicker">GESTÃO DO NEGÓCIO</div><h1>Mais</h1><p>Acesse ferramentas e configurações do estabelecimento.</p></div></div>
              <div className="more-grid">
                <button type="button" className="more-card" onClick={() => setMoreSection("digital")}><span className="more-card-icon"><Send size={20}/></span><strong>Laço Digital</strong><small>Campanhas, presentes e QR Codes</small><ArrowRight size={17}/></button>
                <button type="button" className="more-card" onClick={() => setMoreSection("notifications")}><span className="more-card-icon"><Bell size={20}/></span><strong>Notificações</strong><small>Atualizações da operação</small><ArrowRight size={17}/></button>
                <button type="button" className="more-card" onClick={() => setMoreSection("billing")}><span className="more-card-icon"><CreditCard size={20}/></span><strong>Assinatura</strong><small>Plano, pagamentos e cobrança</small><ArrowRight size={17}/></button>
                <button type="button" className="more-card" onClick={() => setMoreSection("settings")}><span className="more-card-icon"><Settings size={20}/></span><strong>Configurações</strong><small>Conta e estabelecimento</small><ArrowRight size={17}/></button>
              </div>
            </> : <>
              <button type="button" className="more-back" onClick={() => setMoreSection("menu")}><ChevronLeft size={17}/> Voltar para Mais</button>
              {moreSection === "digital" && <><div className="dashboard-view-heading"><div><div className="auth-kicker">AQUISIÇÃO E RELACIONAMENTO</div><h1>Laço Digital</h1><p>Crie experiências compartilháveis para aproximar novas clientes.</p></div></div><BusinessEntryQrPanel businessId={business.id} /><DigitalEnvelopePanel businessId={business.id} /></>}
              {moreSection === "notifications" && <><div className="dashboard-view-heading"><div><div className="auth-kicker">ACOMPANHAMENTO</div><h1>Notificações</h1><p>Atualizações de agendamentos, chegadas e assinatura.</p></div></div><NotificationsPanel businessId={business.id} /></>}
              {moreSection === "billing" && <><div className="dashboard-view-heading"><div><div className="auth-kicker">CONTA ZORVIA</div><h1>Assinatura</h1><p>Gerencie seu plano e acompanhe os pagamentos.</p></div></div><BillingPanel businessId={business.id} businessName={business.name} userId={session.user.id} /></>}
              {moreSection === "settings" && <><div className="dashboard-view-heading"><div><div className="auth-kicker">PREFERÊNCIAS</div><h1>Configurações</h1><p>Gerencie o acesso e o estabelecimento ativo.</p></div></div><BusinessShowcasePanel businessId={business.id}/><section className="settings-panel"><div><span>ESTABELECIMENTO ATIVO</span>{businesses.length > 1 ? <BusinessSwitcher businesses={businesses} business={business} onChange={onBusinessChange}/> : <strong>{business.name}</strong>}</div><div><span>CONTA CONECTADA</span><strong>{session.user.email}</strong></div><button type="button" className="dashboard-secondary" onClick={onSignOut}><LogOut size={16}/> Sair da ZORVIA</button></section></>}
            </>}
          </section>}
                    {selectedCustomer && <div className="customer-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedCustomer(null); }}>
            <section className="customer-modal" role="dialog" aria-modal="true" aria-labelledby="customer-profile-title">
              <div className="customer-form-heading"><div><div className="auth-kicker">PERFIL DA CLIENTE</div><h2 id="customer-profile-title">Editar informações</h2><p>Atualize os dados e as preferências de comunicação desta cliente.</p></div><button type="button" className="form-close" onClick={() => setSelectedCustomer(null)} aria-label="Fechar">×</button></div>
              <form className="customer-edit-form" onSubmit={updateCustomer}>
                <div className="customer-fields">
                  <label>Nome completo<input value={editName} onChange={(event) => setEditName(event.target.value)} required maxLength={120} /></label>
                  <label>Telefone<input value={editPhone} onChange={(event) => setEditPhone(event.target.value)} placeholder="(00) 00000-0000" maxLength={30} /></label>
                  <label>E-mail<input type="email" value={editEmail} onChange={(event) => setEditEmail(event.target.value)} maxLength={255} /></label>
                  <label className="customer-notes">Observações<textarea value={editNotes} onChange={(event) => setEditNotes(event.target.value)} maxLength={1000} /></label>
                </div>
                <label className="consent-check"><input type="checkbox" checked={editConsent} onChange={(event) => setEditConsent(event.target.checked)} /> A cliente autorizou receber comunicações deste estabelecimento.</label>
                <p className="consent-hint">Altere esta opção somente conforme a autorização efetivamente concedida pela cliente.</p>
                {error && <div className="form-alert error" role="alert">{error}</div>}
                <div className="customer-edit-actions"><button type="button" className="dashboard-secondary" onClick={() => setSelectedCustomer(null)}>Cancelar</button><button className="dashboard-primary" type="submit" disabled={busy}>{busy ? <><LoaderCircle className="spin" size={16} /> Salvando...</> : <><Check size={16} /> Salvar alterações</>}</button></div>
              </form>
              <CustomerLoyaltyPanel businessId={business.id} businessName={business.name} customerId={selectedCustomer.id} customerName={selectedCustomer.full_name} refreshKey={loyaltyRefreshKey} />
              <section className="visit-history">
                <div className="visit-section-heading"><div><div className="auth-kicker">RELACIONAMENTO</div><h3><History size={17} /> Histórico de atendimentos</h3><p>Registre os serviços realizados e mantenha a trajetória desta cliente organizada.</p></div><span className="visit-count">{visits.length} {visits.length === 1 ? "registro" : "registros"}</span></div>
                <form className="visit-form" onSubmit={createVisit}>
                  <div className="visit-form-grid">
                    <label>Serviço realizado<select value={visitServiceId} onChange={(event) => { const next = event.target.value; setVisitServiceId(next); const option = services.find((item) => item.id === next); if (option && (!visitAmount || Number(visitAmount.replace(/\./g, "").replace(",", ".")) === 0)) setVisitAmount(formatMoneyValue(Number(option.price))); }}><option value="">Não especificado</option>{services.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
                    <label>Profissional<select value={visitProfessionalId} onChange={(event) => setVisitProfessionalId(event.target.value)}><option value="">Não especificada</option>{professionals.map((item) => <option key={item.id} value={item.id}>{item.display_name}</option>)}</select></label>
                    <label>Data e horário<input type="datetime-local" value={visitOccurredAt} onChange={(event) => setVisitOccurredAt(event.target.value)} required /></label>
                    <label>Valor cobrado (R$)<input inputMode="numeric" value={visitAmount} onChange={(event) => setVisitAmount(formatMoneyInput(event.target.value))} placeholder="0,00" maxLength={15} /><small>As casas decimais são preenchidas automaticamente.</small></label>
                    <label>Pagamento<select value={visitPaymentStatus} onChange={(event) => setVisitPaymentStatus(event.target.value as "pending" | "paid")}><option value="pending">Pendente de confirmação</option><option value="paid">Pago</option></select><small>Confirme como pago somente após receber o valor.</small></label>
                    <label className="visit-notes">Observações<textarea value={visitNotes} onChange={(event) => setVisitNotes(event.target.value)} maxLength={1000} placeholder="Detalhes relevantes deste atendimento" /></label>
                  </div>
                  {error && <div className="form-alert error" role="alert">{error}</div>}
                  <button className="dashboard-primary" type="submit" disabled={visitBusy}>{visitBusy ? <><LoaderCircle className="spin" size={16} /> Registrando...</> : <><Plus size={16} /> Registrar atendimento</>}</button>
                </form>
                <div className="visit-list">
                  {visitsLoading ? <div className="visit-empty">Carregando histórico...</div> : visits.length ? visits.map((visit) => <article className={`visit-row${visit.reversed_at ? " visit-row-reversed" : ""}`} key={visit.id}><span className="visit-icon"><CalendarDays size={17} /></span><div className="visit-main"><strong>{visit.service_name}</strong><span>{new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(visit.occurred_at))}{visit.professional_name ? ` • ${visit.professional_name}` : ""}</span>{visit.reversed_at && <small className="visit-reversed-label">Estornado • {visit.reversal_reason}</small>}{visit.notes && <small>{visit.notes}</small>}</div><strong className="visit-amount">{visit.amount === null ? "—" : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(visit.amount))}</strong>{visit.reversed_at ? <span className="visit-reversed-badge">Estornado</span> : <><span className={`visit-payment-status ${visit.payment_status}`}>{visit.payment_status === "paid" ? "Pago" : "Pagamento pendente"}</span><button type="button" className="visit-payment-button" disabled={visitBusy} onClick={() => void updateVisitPaymentStatus(visit)}>{visit.payment_status === "paid" ? "Marcar pendente" : "Confirmar pagamento"}</button><button type="button" className="visit-reverse-button" disabled={visitBusy} onClick={() => openReversalDialog(visit)} aria-label={`Estornar atendimento: ${visit.service_name}`} title="Estornar atendimento"><RotateCcw size={14} /> <span>Estornar</span></button></>}</article>) : <div className="visit-empty">Ainda não há atendimentos registrados para esta cliente.</div>}
                </div>
                {reversalTarget && <div className="visit-reversal-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !visitBusy) setReversalTarget(null); }}>
                  <section className="visit-reversal-dialog" role="dialog" aria-modal="true" aria-labelledby="visit-reversal-title">
                    <div className="visit-reversal-icon"><RotateCcw size={20} /></div>
                    <h3 id="visit-reversal-title">Estornar atendimento</h3>
                    <p>O registro será mantido no histórico. Os carimbos relacionados serão revertidos e benefícios ainda disponíveis poderão ser revogados. Se o atendimento afetar um benefício já resgatado, o sistema bloqueará a operação sem aplicar alterações.</p>
                    <label htmlFor="visit-reversal-reason">Motivo do estorno</label>
                    <textarea id="visit-reversal-reason" value={reversalReason} onChange={(event) => setReversalReason(event.target.value)} maxLength={500} rows={3} placeholder="Descreva o motivo (mínimo de 3 caracteres)." autoFocus />
                    <small>{reversalReason.trim().length}/500 caracteres</small>
                    {error && <div className="form-alert error" role="alert">{error}</div>}
                    <div className="visit-reversal-actions">
                      <button type="button" className="dashboard-secondary" disabled={visitBusy} onClick={() => setReversalTarget(null)}>Cancelar</button>
                      <button type="button" className="visit-reversal-confirm" disabled={visitBusy || reversalReason.trim().length < 3} onClick={() => void confirmVisitReversal()}>{visitBusy ? <><LoaderCircle className="spin" size={15} /> Processando...</> : <><RotateCcw size={15} /> Confirmar estorno</>}</button>
                    </div>
                  </section>
                </div>}
              </section>
            </section>
          </div>}
        </section>
      </div>
      <nav className="dashboard-bottom-nav" aria-label="Navegação principal">
        <button type="button" className={activeSection === "home" ? "bottom-nav-item active" : "bottom-nav-item"} onClick={() => setActiveSection("home")}><House size={20}/><span>Início</span></button>
        <button type="button" className={activeSection === "agenda" ? "bottom-nav-item active" : "bottom-nav-item"} onClick={() => setActiveSection("agenda")}><CalendarDays size={20}/><span>Agenda</span></button>
        <button type="button" className={activeSection === "customers" ? "bottom-nav-item active" : "bottom-nav-item"} onClick={() => setActiveSection("customers")}><Users size={20}/><span>Clientes</span></button>
        <button type="button" className={activeSection === "loyalty" ? "bottom-nav-item active" : "bottom-nav-item"} onClick={() => setActiveSection("loyalty")}><Gift size={20}/><span>Fidelidade</span></button>
        <button type="button" className={activeSection === "more" ? "bottom-nav-item active" : "bottom-nav-item"} onClick={() => { setActiveSection("more"); setMoreSection("menu"); }}><Menu size={20}/><span>Mais</span></button>
      </nav>
    </main>
  );
}

function Workspace({ session, business, businesses, onBusinessChange, onSignOut, onBusinessUpdated }: { session: Session; business: Business; businesses: Business[]; onBusinessChange: (business: Business) => void; onSignOut: () => void; onBusinessUpdated: (business: Business) => void }) {
  const [step, setStep] = useState(Math.min(4, Math.max(2, business.onboarding_step ?? 2)));
  const [services, setServices] = useState<ServiceDraft[]>([{ name: "", duration_minutes: 60, price: "" }]);
  const [professionals, setProfessionals] = useState<ProfessionalDraft[]>([{ display_name: "", phone: "", email: "" }]);
  const [hours, setHours] = useState<BusinessHourDraft[]>(weekDays.map((_, day) => ({ day_of_week: day, opens_at: day === 0 ? null : "09:00", closes_at: day === 0 ? null : "18:00", is_closed: day === 0 })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saved, setSaved] = useState((business.onboarding_step ?? 0) >= 4);

  useEffect(() => {
    let active = true;
    async function loadSetup() {
      const supabase = getSupabaseClient();
      const [serviceResult, professionalResult, hoursResult] = await Promise.all([
        supabase.from("services").select("name,duration_minutes,price").eq("business_id", business.id).order("created_at"),
        supabase.from("professionals").select("display_name,phone,email").eq("business_id", business.id).order("created_at"),
        supabase.from("business_hours").select("day_of_week,opens_at,closes_at,is_closed").eq("business_id", business.id).order("day_of_week"),
      ]);
      if (!active) return;
      if (serviceResult.error || professionalResult.error || hoursResult.error) {
        setError(serviceResult.error?.message || professionalResult.error?.message || hoursResult.error?.message || "Não foi possível carregar a configuração.");
        return;
      }
      if (serviceResult.data?.length) setServices(serviceResult.data.map((item) => ({ name: item.name, duration_minutes: item.duration_minutes, price: String(item.price ?? "") })));
      if (professionalResult.data?.length) setProfessionals(professionalResult.data.map((item) => ({ display_name: item.display_name, phone: item.phone ?? "", email: item.email ?? "" })));
      if (hoursResult.data?.length) setHours(weekDays.map((_, day) => hoursResult.data.find((item) => item.day_of_week === day) ?? { day_of_week: day, opens_at: "", closes_at: "", is_closed: true }));
    }
    void loadSetup();
    return () => { active = false; };
  }, [business.id]);

  async function saveStep(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      const supabase = getSupabaseClient();
      if (step === 2) {
        const valid = services.filter((item) => item.name.trim());
        if (!valid.length) throw new Error("Cadastre pelo menos um serviço para continuar.");
        const { error: deleteError } = await supabase.from("services").delete().eq("business_id", business.id);
        if (deleteError) throw deleteError;
        const { error: insertError } = await supabase.from("services").insert(valid.map((item) => ({ business_id: business.id, name: item.name.trim(), duration_minutes: Number(item.duration_minutes), price: Number(item.price || 0) })));
        if (insertError) throw insertError;
      } else if (step === 3) {
        const valid = professionals.filter((item) => item.display_name.trim());
        if (!valid.length) throw new Error("Cadastre pelo menos um profissional para continuar.");
        const { error: deleteError } = await supabase.from("professionals").delete().eq("business_id", business.id);
        if (deleteError) throw deleteError;
        const { error: insertError } = await supabase.from("professionals").insert(valid.map((item) => ({ business_id: business.id, display_name: item.display_name.trim(), phone: item.phone.trim() || null, email: item.email.trim() || null })));
        if (insertError) throw insertError;
      } else if (step === 4) {
        const invalid = hours.find((item) => !item.is_closed && (!item.opens_at || !item.closes_at || item.closes_at <= item.opens_at));
        if (invalid) throw new Error("Confira os horários: o fechamento precisa ser posterior à abertura.");
        const { error: hoursError } = await supabase.from("business_hours").upsert(hours.map((item) => ({ business_id: business.id, day_of_week: item.day_of_week, opens_at: item.is_closed ? null : item.opens_at, closes_at: item.is_closed ? null : item.closes_at, is_closed: item.is_closed })), { onConflict: "business_id,day_of_week" });
        if (hoursError) throw hoursError;
        const { data, error: updateError } = await supabase.from("businesses").update({ onboarding_step: 4, onboarding_completed_at: new Date().toISOString() }).eq("id", business.id).select("id,name,slug,segment,onboarding_step").single();
        if (updateError) throw updateError;
        onBusinessUpdated(data);
        setSaved(true);
        setNotice("Configuração inicial salva. Seu estabelecimento está pronto para a próxima etapa da plataforma.");
        return;
      }
      const next = step + 1;
      const { data, error: updateError } = await supabase.from("businesses").update({ onboarding_step: next }).eq("id", business.id).select("id,name,slug,segment,onboarding_step").single();
      if (updateError) throw updateError;
      onBusinessUpdated(data);
      setStep(next);
      setNotice("Etapa salva. Você pode continuar de onde parou.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Não foi possível salvar esta etapa.");
    } finally { setBusy(false); }
  }

  const progress = saved ? 100 : step === 2 ? 50 : step === 3 ? 75 : 90;
  if (saved) return <CustomerDashboard session={session} business={business} businesses={businesses} onBusinessChange={onBusinessChange} onSignOut={onSignOut} />;
  return (
    <main className="workspace-shell">
      <header className="workspace-topbar"><a className="wordmark" href="/">ZORVIA<span>.</span></a><div className="workspace-user">{businesses.length > 1 && <BusinessSwitcher businesses={businesses} business={business} onChange={onBusinessChange} />}<span>{session.user.email}</span><button className="logout-button" onClick={onSignOut}><LogOut size={16} /> Sair</button></div></header>
      <section className="setup-card onboarding-card">
        <div className="setup-icon"><Sparkles size={23} /></div>
        <div className="auth-kicker">CONFIGURAÇÃO INICIAL • {business.name}</div>
        <h1>{saved ? "Seu espaço está preparado." : step === 2 ? "Quais serviços você oferece?" : step === 3 ? "Quem faz parte da equipe?" : "Quando seu espaço funciona?"}</h1>
        <p>{saved ? "Serviços, equipe e horários foram registrados. A base da sua operação está pronta." : step === 2 ? "Adicione os principais serviços para organizar o catálogo do estabelecimento." : step === 3 ? "Cadastre os profissionais que atendem suas clientes. Você poderá ajustar a equipe depois." : "Defina os horários de funcionamento de cada dia. Marque como fechado quando não houver atendimento."}</p>
        {!saved && <><div className="progress-track"><span style={{ width: progress + "%" }} /></div><div className="progress-label">Etapa {step - 1} de 3 • {progress}% concluído</div></>}
        {saved ? <div className="workspace-next"><strong><Check size={16} /> Estabelecimento configurado</strong><span>{business.name} já possui seus dados iniciais salvos. Os próximos módulos serão liberados conforme a evolução da plataforma.</span></div> :
        <form className="auth-form onboarding-form" onSubmit={saveStep}>
          {step === 2 && <div className="repeat-list">{services.map((item, index) => <div className="repeat-card" key={index}><div className="repeat-heading"><strong>Serviço {index + 1}</strong>{services.length > 1 && <button type="button" className="text-action" onClick={() => setServices((items) => items.filter((_, i) => i !== index))}>Remover</button>}</div><label>Nome do serviço<input value={item.name} onChange={(e) => setServices((items) => items.map((v, i) => i === index ? { ...v, name: e.target.value } : v))} placeholder="Ex.: Manicure tradicional" /></label><div className="field-pair"><label>Duração<select value={item.duration_minutes} onChange={(e) => setServices((items) => items.map((v, i) => i === index ? { ...v, duration_minutes: Number(e.target.value) } : v))}>{[15,30,45,60,90,120,180].map((n) => <option key={n} value={n}>{n} minutos</option>)}</select></label><label>Preço (R$)<input inputMode="decimal" type="number" min="0" step="0.01" value={item.price} onChange={(e) => setServices((items) => items.map((v, i) => i === index ? { ...v, price: e.target.value } : v))} placeholder="0,00" /></label></div></div>)}</div>}
          {step === 3 && <div className="repeat-list">{professionals.map((item, index) => <div className="repeat-card" key={index}><div className="repeat-heading"><strong>Profissional {index + 1}</strong>{professionals.length > 1 && <button type="button" className="text-action" onClick={() => setProfessionals((items) => items.filter((_, i) => i !== index))}>Remover</button>}</div><label>Nome<input value={item.display_name} onChange={(e) => setProfessionals((items) => items.map((v, i) => i === index ? { ...v, display_name: e.target.value } : v))} placeholder="Nome da profissional" /></label><div className="field-pair"><label>Telefone<input value={item.phone} onChange={(e) => setProfessionals((items) => items.map((v, i) => i === index ? { ...v, phone: e.target.value } : v))} placeholder="(00) 00000-0000" /></label><label>E-mail<input type="email" value={item.email} onChange={(e) => setProfessionals((items) => items.map((v, i) => i === index ? { ...v, email: e.target.value } : v))} placeholder="profissional@email.com" /></label></div></div>)}</div>}
          {step === 4 && <div className="hours-list">{hours.map((item) => <div className="hours-row" key={item.day_of_week}><strong>{weekDays[item.day_of_week]}</strong><label className="closed-toggle"><input type="checkbox" checked={item.is_closed} onChange={(e) => setHours((items) => items.map((v) => v.day_of_week === item.day_of_week ? { ...v, is_closed: e.target.checked } : v))} /> Fechado</label><div className="hours-times"><input aria-label="Abertura" type="time" value={item.opens_at ?? ""} disabled={item.is_closed} onChange={(e) => setHours((items) => items.map((v) => v.day_of_week === item.day_of_week ? { ...v, opens_at: e.target.value } : v))} /><span>às</span><input aria-label="Fechamento" type="time" value={item.closes_at ?? ""} disabled={item.is_closed} onChange={(e) => setHours((items) => items.map((v) => v.day_of_week === item.day_of_week ? { ...v, closes_at: e.target.value } : v))} /></div></div>)}</div>}
          {error && <div className="form-alert error" role="alert">{error}</div>}
          {notice && <div className="form-alert success" role="status">{notice}</div>}
          <button className="secondary-add" type="button" onClick={() => step === 2 ? setServices((items) => [...items, { name: "", duration_minutes: 60, price: "" }]) : step === 3 ? setProfessionals((items) => [...items, { display_name: "", phone: "", email: "" }]) : setHours((items) => items)}>{step === 2 ? "+ Adicionar outro serviço" : step === 3 ? "+ Adicionar profissional" : "Horários aplicados por dia"}</button>
          <button className="auth-submit" type="submit" disabled={busy}>{busy ? <><LoaderCircle className="spin" size={17} /> Salvando...</> : <>{step === 4 ? "Concluir configuração" : "Salvar e continuar"} <ArrowRight size={17} /></>}</button>
        </form>}
        <p className="setup-email">Conta conectada: {session.user.email}</p>
      </section>
    </main>
  );
}


function App() {
  const cardToken = window.location.pathname === "/cartao" ? window.location.hash.replace(/^#/, "") : "";
  const publicEntryToken = window.location.pathname.startsWith("/e/") ? window.location.pathname.slice(3).split("/")[0] : "";
  const digitalEnvelopeToken = window.location.pathname.startsWith("/l/") ? window.location.pathname.slice(3).split("/")[0] : "";
  const friendVoucherToken = window.location.pathname.startsWith("/amiga/") ? window.location.pathname.slice(7).split("/")[0] : "";
  const reviewToken = window.location.pathname.startsWith("/avaliar/") ? window.location.pathname.slice(9).split("/")[0] : "";
  const isPlatformRoute = ["/app", "/login", "/cadastro"].includes(window.location.pathname);
  const [session, setSession] = useState<Session | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [loading, setLoading] = useState(true);
  const [workspaceError, setWorkspaceError] = useState("");

  useEffect(() => {
    if (!isSupabaseConfigured) { setLoading(false); return; }
    const supabase = getSupabaseClient();
    let active = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) setWorkspaceError(getFriendlyError(error));
      setSession(data.session);
      setLoading(false);
    }).catch((error: unknown) => {
      if (active) { setWorkspaceError(getFriendlyError(error)); setLoading(false); }
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) {
        setSession(nextSession);
        if (!nextSession) { setBusiness(null); setBusinesses([]); }
      }
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    const userId = session?.user.id ?? "";
    if (!userId || !isSupabaseConfigured) { setBusiness(null); setBusinesses([]); return; }
    let active = true;
    setBusiness(null);
    setBusinesses([]);
    setWorkspaceError("");
    async function loadBusiness() {
      try {
        const supabase = getSupabaseClient();
        const { data: memberships, error: memberError } = await supabase.from("business_members").select("business_id").eq("user_id", userId);
        if (memberError) throw memberError;
        if (!memberships?.length) { if (active) { setBusiness(null); setBusinesses([]); } return; }
        const ids = [...new Set(memberships.map((membership) => membership.business_id))];
        const { data, error: businessError } = await supabase.from("businesses")
          .select("id,name,slug,segment,onboarding_step")
          .in("id", ids)
          .order("name", { ascending: true })
          .order("id", { ascending: true });
        if (businessError) throw businessError;
        if (!active) return;
        const available = data ?? [];
        setBusinesses(available);
        if (!available.length) { setBusiness(null); return; }
        const storageKey = `zorvia:last-business:${userId}`;
        let rememberedId = "";
        try { rememberedId = window.localStorage.getItem(storageKey) ?? ""; } catch { /* armazenamento indisponível */ }
        const selected = available.find((item) => item.id === rememberedId) ?? available[0];
        setBusiness(selected);
        try { window.localStorage.setItem(storageKey, selected.id); } catch { /* armazenamento indisponível */ }
      } catch (error) {
        if (active) setWorkspaceError(getFriendlyError(error));
      }
    }
    void loadBusiness();
    return () => { active = false; };
  }, [session?.user.id]);

  async function signOut() {
    await getSupabaseClient().auth.signOut();
    setSession(null);
    setBusiness(null);
    setBusinesses([]);
  }

  function changeBusiness(nextBusiness: Business) {
    if (!session || nextBusiness.id === business?.id || !businesses.some((item) => item.id === nextBusiness.id)) return;
    try { window.localStorage.setItem(`zorvia:last-business:${session.user.id}`, nextBusiness.id); } catch { /* armazenamento indisponível */ }
    setBusiness(nextBusiness);
  }

  if (cardToken) return <PublicLoyaltyCard token={cardToken} />;
  if (digitalEnvelopeToken) return <DigitalEnvelopePage token={digitalEnvelopeToken} />;
  if (friendVoucherToken) return <FriendVoucherPage token={friendVoucherToken} />;
  if (reviewToken) return <PublicReviewPage token={reviewToken} />;
  if (publicEntryToken) return <PublicEntryPage token={publicEntryToken} />;
  if (!isPlatformRoute) return <LandingPage />;
  if (loading) return <main className="auth-loading"><LoaderCircle className="spin" size={24} /><span>Preparando seu espaço...</span></main>;
  const isPasswordRecovery = window.location.hash.includes("type=recovery");
  if (!session || isPasswordRecovery) return <AuthScreen onAuthenticated={setSession} />;
  if (workspaceError) return <main className="auth-loading"><p>{workspaceError}</p><button className="logout-button" onClick={signOut}>Sair e tentar novamente</button></main>;
  if (!business) return <BusinessSetup session={session} onCreated={setBusiness} onSignOut={signOut} />;
  return <Workspace key={business.id} session={session} business={business} businesses={businesses} onBusinessChange={changeBusiness} onBusinessUpdated={setBusiness} onSignOut={signOut} />;
}

export default App;