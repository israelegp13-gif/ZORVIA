import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Check, Eye, EyeOff, LoaderCircle, LogOut, ShieldCheck, Sparkles } from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import { getSupabaseClient, isSupabaseConfigured } from "./lib/supabase";

type AuthMode = "login" | "signup" | "forgot" | "update-password";
type Business = { id: string; name: string; slug: string; segment: string | null; onboarding_step: number };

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
  const [mode, setMode] = useState<AuthMode>("login");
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
            emailRedirectTo: window.location.origin,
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
          redirectTo: window.location.origin,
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
  const subtitle = mode === "signup" ? "Crie sua conta e prepare seu negócio para crescer com relacionamentos mais inteligentes." : mode === "forgot" ? "Informe seu e-mail para receber um link seguro de recuperação." : mode === "update-password" ? "Escolha uma senha segura para continuar." : "Entre na sua plataforma de relacionamento inteligente.";

  return (
    <main className="auth-shell">
      <section className="auth-brand-panel">
        <a className="wordmark" href="/" aria-label="ZORVIA início">ZORVIA<span>.</span></a>
        <div className="auth-brand-copy">
          <div className="eyebrow"><Sparkles size={14} /> BEAUTYTECH • RELACIONAMENTO INTELIGENTE</div>
          <h1>Transforme conexões em <span>recorrência.</span></h1>
          <p>A tecnologia que ajuda negócios de beleza a cultivar relacionamentos duradouros com cada cliente.</p>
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
      const { data: business, error: readError } = await supabase.from("businesses").select("id,name,slug,segment,onboarding_step").eq("id", data).single();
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

function Workspace({ session, business, onSignOut }: { session: Session; business: Business; onSignOut: () => void }) {
  return (
    <main className="workspace-shell">
      <header className="workspace-topbar"><a className="wordmark" href="/">ZORVIA<span>.</span></a><div className="workspace-user"><span>{session.user.email}</span><button className="logout-button" onClick={onSignOut}><LogOut size={16} /> Sair</button></div></header>
      <section className="setup-card workspace-welcome">
        <div className="setup-icon"><Check size={23} /></div>
        <div className="auth-kicker">ESTABELECIMENTO CONECTADO</div>
        <h1>{business.name}</h1>
        <p>Seu espaço foi criado. Esta é a base da sua operação ZORVIA.</p>
        <div className="progress-track"><span style={{ width: `${Math.min(100, Math.max(0, business.onboarding_step) * 25)}%` }} /></div>
        <div className="progress-label">Configuração inicial • etapa {business.onboarding_step} de 4</div>
        <div className="workspace-next"><strong>Próxima etapa</strong><span>Vamos organizar seus serviços, equipe e horários de atendimento.</span></div>
      </section>
    </main>
  );
}

function App() {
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

  if (loading) return <main className="auth-loading"><LoaderCircle className="spin" size={24} /><span>Preparando seu espaço...</span></main>;
  const isPasswordRecovery = window.location.hash.includes("type=recovery");
  if (!session || isPasswordRecovery) return <AuthScreen onAuthenticated={setSession} />;
  if (workspaceError) return <main className="auth-loading"><p>{workspaceError}</p><button className="logout-button" onClick={signOut}>Sair e tentar novamente</button></main>;
  if (!business) return <BusinessSetup session={session} onCreated={setBusiness} onSignOut={signOut} />;
  return <Workspace session={session} business={business} onSignOut={signOut} />;
}

export default App;
