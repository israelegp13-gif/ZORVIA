import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Check, Eye, EyeOff, LoaderCircle, LogOut, ShieldCheck, Sparkles } from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import { getSupabaseClient, isSupabaseConfigured } from "./lib/supabase";

type AuthMode = "login" | "signup" | "forgot" | "update-password";
type Business = { id: string; name: string; slug: string; segment: string | null; onboarding_step?: number };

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
        if (data.session) onAuthenticated(data.session);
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

  const title = mode === "signup" ? "Seu próximo capítulo começa aqui." : mode === "forgot" ? "Vamos recuperar seu acesso." : mode === "update-password" ? "Crie uma nova senha." : "Bem-vindo de volta.";
  const subtitle = mode === "signup" ? "Crie sua conta para começar a configurar o perfil do seu negócio na ZORVIA." : mode === "forgot" ? "Informe seu e-mail para receber um link seguro de recuperação." : mode === "update-password" ? "Escolha uma senha segura para continuar." : "Acesse sua área de negócio e continue de onde parou.";

  return (
    <main className="auth-shell">
      <section className="auth-brand-panel">
        <a className="wordmark" href="/" aria-label="ZORVIA início">ZORVIA<span>.</span></a>
        <div className="auth-brand-copy">
          <div className="eyebrow"><Sparkles size={14} /> BEAUTYTECH • RELACIONAMENTO INTELIGENTE</div>
          <h1>Transforme conexões em <span>recorrência.</span></h1>
          <p>A ZORVIA está sendo construída para ajudar negócios de beleza a acompanhar clientes e criar oportunidades de retorno.</p>
        </div>
        <div className="auth-trust"><ShieldCheck size={16} /> Seus dados protegidos por acesso seguro e isolamento por negócio.</div>
        <div className="auth-orb" aria-hidden="true"><i /><i /><i /><b>Z</b></div>
      </section>
      <section className="auth-form-panel">
        <div className="auth-form-wrap">
          <div className="mobile-wordmark wordmark">ZORVIA<span>.</span></div>
          <div className="auth-kicker">SUA JORNADA ZORVIA</div>
          <h2>{title}</h2>
          <p className="auth-subtitle">{subtitle}</p>
          <form className="auth-form" onSubmit={submit}>
            {mode === "signup" && <label>Seu nome<input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Como podemos chamar você?" required /></label>}
            {mode !== "update-password" && <label>E-mail<input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@seudominio.com" required /></label>}
            {mode !== "forgot" && <label>{mode === "update-password" ? "Nova senha" : "Senha"}<span className="password-field"><input type={showPassword ? "text" : "password"} autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Mínimo de 6 caracteres" minLength={6} required /><button className="password-toggle" type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></span></label>}
            {mode === "update-password" && <label>Confirme a nova senha<input type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} minLength={6} required /></label>}
            {mode === "login" && <button className="forgot-link" type="button" onClick={() => { setMode("forgot"); setError(""); setMessage(""); }}>Esqueci minha senha</button>}
            {error && <div className="form-alert error" role="alert">{error}</div>}
            {message && <div className="form-alert success" role="status">{message}</div>}
            <button className="auth-submit" type="submit" disabled={busy}>
              {busy ? <><LoaderCircle className="spin" size={17} /> Aguarde...</> : <>{mode === "signup" ? "Criar minha conta" : mode === "forgot" ? "Enviar link de recuperação" : mode === "update-password" ? "Salvar nova senha" : "Entrar na ZORVIA"} <ArrowRight size={17} /></>}
            </button>
          </form>
          <div className="auth-switch">
            {mode === "login" ? <>Ainda não tem uma conta? <button type="button" onClick={() => { setMode("signup"); setError(""); setMessage(""); }}>Comece agora</button></> :
              mode === "signup" ? <>Já tem uma conta? <button type="button" onClick={() => { setMode("login"); setError(""); setMessage(""); }}>Entrar</button></> :
              <button type="button" onClick={() => { setMode("login"); setError(""); setMessage(""); }}>Voltar para entrar</button>}
          </div>
          <p className="auth-legal">Ao continuar, você concorda com os termos de uso e a política de privacidade da ZORVIA.</p>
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

function Workspace({ session, business, onSignOut, onBusinessUpdated }: { session: Session; business: Business; onSignOut: () => void; onBusinessUpdated: (business: Business) => void }) {
  const [step, setStep] = useState(Math.min(4, Math.max(2, business.onboarding_step ?? 2)));
  const [services, setServices] = useState<ServiceDraft[]>([{ name: "", duration_minutes: 60, price: "" }]);
  const [professionals, setProfessionals] = useState<ProfessionalDraft[]>([{ display_name: "", phone: "", email: "" }]);
  const [hours, setHours] = useState<BusinessHourDraft[]>(weekDays.map((_, day) => ({ day_of_week: day, opens_at: day === 0 ? null : "09:00", closes_at: day === 0 ? null : "18:00", is_closed: day === 0 })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saved, setSaved] = useState(false);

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
  return (
    <main className="workspace-shell">
      <header className="workspace-topbar"><a className="wordmark" href="/">ZORVIA<span>.</span></a><div className="workspace-user"><span>{session.user.email}</span><button className="logout-button" onClick={onSignOut}><LogOut size={16} /> Sair</button></div></header>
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

function LandingPage() {
  return (
    <main>
      <nav className="topbar" aria-label="Navegação principal">
        <a className="wordmark" href="/" aria-label="ZORVIA início">ZORVIA<span>.</span></a>
        <div className="nav-links">
          <a href="#plataforma">A plataforma</a>
          <a href="#visao">Nossa visão</a>
        </div>
        <a className="nav-cta" href="/app">Acessar plataforma <ArrowRight size={16} /></a>
      </nav>
      <section className="hero" id="inicio">
        <div className="hero-glow" aria-hidden="true" />
        <div className="hero-content">
          <div className="eyebrow"><Sparkles size={14} /> BEAUTYTECH • RELACIONAMENTO COM CLIENTES</div>
          <h1>Suas clientes têm<br /><span>motivos para voltar.</span></h1>
          <p className="hero-copy">A ZORVIA está sendo construída para ajudar negócios de beleza a organizar o relacionamento com suas clientes, acompanhar visitas e criar oportunidades de retorno.</p>
          <a className="primary-cta" href="#plataforma">Conheça a proposta <ArrowRight size={18} /></a>
          <div className="hero-note"><span className="status-dot" /> Plataforma em desenvolvimento para negócios de beleza.</div>
        </div>
        <div className="orbital-art" aria-hidden="true">
          <div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="orbit orbit-three" />
          <div className="core"><span>Z</span></div>
          <i className="spark spark-a" /><i className="spark spark-b" /><i className="spark spark-c" />
        </div>
        <div className="hero-index">01 <span>/</span> 03</div>
      </section>
      <section className="intro section-wrap" id="visao">
        <div className="section-kicker">RELACIONAMENTO NO CENTRO</div>
        <div className="intro-grid">
          <h2>O próximo atendimento começa<br /><em>no relacionamento de hoje.</em></h2>
          <p>Negócios de beleza são feitos de confiança, cuidado e continuidade. A ZORVIA nasce para ajudar profissionais a acompanhar melhor suas clientes e construir uma rotina de relacionamento mais organizada.</p>
        </div>
      </section>
      <section className="platform section-wrap" id="plataforma">
        <div className="section-kicker">A VISÃO DA PLATAFORMA</div>
        <div className="platform-heading">
          <h2>Uma visão mais clara<br /><span>da relação com suas clientes.</span></h2>
          <p>O produto está em construção. Estes são os pilares que orientam seu desenvolvimento.</p>
        </div>
        <div className="pillar-grid">
          <article className="pillar-card"><div className="pillar-top"><span>01</span><Sparkles size={21} strokeWidth={1.6} /></div><h3>Relacionamento organizado</h3><p>Uma base para reunir informações e acompanhar a jornada de cada cliente.</p></article>
          <article className="pillar-card"><div className="pillar-top"><span>02</span><ShieldCheck size={21} strokeWidth={1.6} /></div><h3>Fidelização com propósito</h3><p>Uma experiência pensada para reconhecer a continuidade e incentivar novas visitas.</p></article>
          <article className="pillar-card"><div className="pillar-top"><span>03</span><ArrowRight size={21} strokeWidth={1.6} /></div><h3>Oportunidades de retorno</h3><p>Uma visão para identificar quando uma cliente pode precisar de atenção.</p></article>
        </div>
      </section>
      <footer className="footer">
        <a className="wordmark" href="#inicio">ZORVIA<span>.</span></a>
        <p>O futuro dos relacionamentos começa aqui.</p>
        <span>© {new Date().getFullYear()} ZORVIA. Todos os direitos reservados.</span>
      </footer>
    </main>
  );
}

function App() {
  const isPlatformRoute = ["/app", "/login", "/cadastro"].includes(window.location.pathname);
  const [session, setSession] = useState<Session | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);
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
        if (!nextSession) setBusiness(null);
      }
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!session || !isSupabaseConfigured) { setBusiness(null); return; }
    let active = true;
    async function loadBusiness() {
      try {
        const supabase = getSupabaseClient();
        const { data: memberships, error: memberError } = await supabase.from("business_members").select("business_id").eq("user_id", session!.user.id);
        if (memberError) throw memberError;
        if (!memberships?.length) { if (active) setBusiness(null); return; }
        const ids = memberships.map((membership) => membership.business_id);
        const { data, error: businessError } = await supabase.from("businesses").select("id,name,slug,segment,onboarding_step").in("id", ids).limit(1).maybeSingle();
        if (businessError) throw businessError;
        if (active) setBusiness(data);
      } catch (error) {
        if (active) setWorkspaceError(getFriendlyError(error));
      }
    }
    void loadBusiness();
    return () => { active = false; };
  }, [session]);

  async function signOut() {
    await getSupabaseClient().auth.signOut();
    setSession(null);
    setBusiness(null);
  }

  if (!isPlatformRoute) return <LandingPage />;
  if (loading) return <main className="auth-loading"><LoaderCircle className="spin" size={24} /><span>Preparando seu espaço...</span></main>;
  const isPasswordRecovery = window.location.hash.includes("type=recovery");
  if (!session || isPasswordRecovery) return <AuthScreen onAuthenticated={setSession} />;
  if (workspaceError) return <main className="auth-loading"><p>{workspaceError}</p><button className="logout-button" onClick={signOut}>Sair e tentar novamente</button></main>;
  if (!business) return <BusinessSetup session={session} onCreated={setBusiness} onSignOut={signOut} />;
  return <Workspace session={session} business={business} onBusinessUpdated={setBusiness} onSignOut={signOut} />;
}

export default App;
