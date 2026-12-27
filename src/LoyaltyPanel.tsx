import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CalendarClock, CheckCircle2, Gift, LoaderCircle, Pause, Play, Plus, Sparkles, Ticket, Users } from "lucide-react";
import { getSupabaseClient } from "./lib/supabase";
import "./loyalty.css";

type LoyaltyProgram = {
  id: string; business_id: string; name: string; description: string | null;
  status: "draft" | "active" | "paused" | "ended"; stamps_required: number;
  reward_title: string; reward_description: string | null; validity_days: number | null;
  activated_at: string | null; created_at: string;
};

type LoyaltySummary = { participants: number; available: number; redeemed: number; stamps: number };

const emptySummary: LoyaltySummary = { participants: 0, available: 0, redeemed: 0, stamps: 0 };

export default function LoyaltyPanel({ businessId }: { businessId: string }) {
  const [program, setProgram] = useState<LoyaltyProgram | null>(null);
  const [summary, setSummary] = useState(emptySummary);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("Clube de fidelidade");
  const [description, setDescription] = useState("");
  const [stamps, setStamps] = useState(5);
  const [rewardTitle, setRewardTitle] = useState("");
  const [rewardDescription, setRewardDescription] = useState("");
  const [validity, setValidity] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const supabase = getSupabaseClient();
    const [programResult, membershipsResult, availableResult, redeemedResult, stampsResult] = await Promise.all([
      supabase.from("loyalty_programs").select("id,business_id,name,description,status,stamps_required,reward_title,reward_description,validity_days,activated_at,created_at").eq("business_id", businessId).in("status", ["draft", "active", "paused"]).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("loyalty_memberships").select("id", { count: "exact", head: true }).eq("business_id", businessId).eq("status", "active"),
      supabase.from("loyalty_rewards").select("id", { count: "exact", head: true }).eq("business_id", businessId).eq("status", "available"),
      supabase.from("loyalty_rewards").select("id", { count: "exact", head: true }).eq("business_id", businessId).eq("status", "redeemed"),
      supabase.from("loyalty_ledger").select("id", { count: "exact", head: true }).eq("business_id", businessId).eq("event_type", "stamp"),
    ]);
    const firstError = programResult.error || membershipsResult.error || availableResult.error || redeemedResult.error || stampsResult.error;
    if (firstError) setError(firstError.message);
    else {
      setProgram(programResult.data as LoyaltyProgram | null);
      setSummary({
        participants: membershipsResult.count ?? 0,
        available: availableResult.count ?? 0,
        redeemed: redeemedResult.count ?? 0,
        stamps: stampsResult.count ?? 0,
      });
    }
    setLoading(false);
  }, [businessId]);

  useEffect(() => { void load(); }, [load]);

  async function createProgram(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      const { data, error: rpcError } = await getSupabaseClient().rpc("create_loyalty_program", {
        p_business_id: businessId,
        p_name: name.trim(),
        p_description: description.trim() || null,
        p_stamps_required: stamps,
        p_reward_title: rewardTitle.trim(),
        p_reward_description: rewardDescription.trim() || null,
        p_validity_days: validity ? Number(validity) : null,
      });
      if (rpcError) throw rpcError;
      if (!data) throw new Error("O programa não retornou uma identificação válida.");
      setShowForm(false);
      setNotice("Programa criado como rascunho. Revise as regras antes de ativar.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível criar o programa.");
    } finally { setBusy(false); }
  }

  async function changeStatus(next: "active" | "paused") {
    if (!program) return;
    const message = next === "active"
      ? "Ativar o programa? Somente atendimentos registrados após a ativação e com adesão válida poderão gerar carimbos."
      : "Pausar o programa? Novos carimbos serão interrompidos, mas recompensas já emitidas continuarão preservadas.";
    if (!window.confirm(message)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const { error: rpcError } = await getSupabaseClient().rpc("set_loyalty_program_status", {
        p_program_id: program.id,
        p_status: next,
      });
      if (rpcError) throw rpcError;
      setNotice(next === "active" ? "Programa ativado." : "Programa pausado. O histórico foi preservado.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível alterar o status.");
    } finally { setBusy(false); }
  }

  const statusLabel = program?.status === "active" ? "Ativo" : program?.status === "paused" ? "Pausado" : program?.status === "ended" ? "Encerrado" : "Rascunho";

  return (
    <section className="loyalty-panel" id="fidelidade">
      <div className="loyalty-heading">
        <div>
          <div className="auth-kicker"><Sparkles size={13} /> RELACIONAMENTO CONTÍNUO</div>
          <h2>Fidelidade, com inteligência.</h2>
          <p>Reconheça a frequência das clientes com regras claras e benefícios definidos pelo seu negócio.</p>
        </div>
        {!program && !loading && <button className="dashboard-primary" onClick={() => { setShowForm((v) => !v); setError(""); }}><Plus size={16} /> Configurar programa</button>}
      </div>

      {error && <div className="form-alert error" role="alert">{error}</div>}
      {notice && <div className="form-alert success" role="status">{notice}</div>}

      {loading ? <div className="loyalty-loading"><LoaderCircle className="spin" size={18} /> Consultando programa e indicadores...</div> : program ? (
        <>
          <div className="loyalty-program-card">
            <div className="loyalty-program-top">
              <div className="loyalty-program-icon"><Gift size={21} /></div>
              <span className={"loyalty-status " + program.status}>{statusLabel}</span>
            </div>
            <div className="auth-kicker">PROGRAMA DO ESTABELECIMENTO</div>
            <h3>{program.name}</h3>
            <p>{program.description || "Um programa para valorizar a continuidade das clientes."}</p>
            <div className="loyalty-rule">
              <div><strong>{program.stamps_required}</strong><span>visitas qualificadas</span></div>
              <div className="loyalty-rule-arrow">→</div>
              <div><strong>{program.reward_title}</strong><span>benefício oferecido</span></div>
            </div>
            {program.reward_description && <p className="loyalty-reward-description">{program.reward_description}</p>}
            <div className="loyalty-meta"><span><CalendarClock size={14} /> {program.validity_days ? "Validade de " + program.validity_days + " dias após emissão" : "Sem validade definida"}</span><span>Ativado: {program.activated_at ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(new Date(program.activated_at)) : "Ainda não"}</span></div>
            <div className="loyalty-actions">
              {program.status === "draft" || program.status === "paused" ? <button className="dashboard-primary" disabled={busy} onClick={() => void changeStatus("active")}><Play size={15} /> {busy ? "Aguarde..." : "Ativar programa"}</button> : null}
              {program.status === "active" ? <button className="dashboard-secondary" disabled={busy} onClick={() => void changeStatus("paused")}><Pause size={15} /> {busy ? "Aguarde..." : "Pausar programa"}</button> : null}
              <button className="dashboard-secondary" disabled={busy} onClick={() => void load()}>Atualizar indicadores</button>
            </div>
          </div>
          <div className="loyalty-metrics">
            <article><span><Users size={16} /></span><strong>{summary.participants}</strong><small>Participantes ativos</small></article>
            <article><span><Gift size={16} /></span><strong>{summary.available}</strong><small>Recompensas disponíveis</small></article>
            <article><span><CheckCircle2 size={16} /></span><strong>{summary.redeemed}</strong><small>Recompensas resgatadas</small></article>
            <article><span><Ticket size={16} /></span><strong>{summary.stamps}</strong><small>Carimbos registrados</small></article>
          </div>
          <p className="loyalty-footnote">Indicadores calculados a partir dos registros deste estabelecimento. A adesão exige ciência explícita da cliente; cadastro não significa participação automática.</p>
        </>
      ) : (
        <div className="loyalty-empty">
          <div className="loyalty-empty-icon"><Gift size={23} /></div>
          <h3>Seu programa começa com uma boa regra.</h3>
          <p>Defina quantas visitas qualificadas liberam um benefício. Você poderá revisar as condições antes de ativar.</p>
          <button className="dashboard-primary" onClick={() => setShowForm(true)}><Plus size={16} /> Criar primeiro programa</button>
        </div>
      )}

      {showForm && !program && <form className="loyalty-form" onSubmit={createProgram}>
        <div className="customer-form-heading"><div><div className="auth-kicker">CONFIGURAÇÃO DO PROGRAMA</div><h3>Desenhe uma recompensa sustentável.</h3><p>As regras ficam em rascunho até você decidir ativar.</p></div><button type="button" className="form-close" onClick={() => setShowForm(false)} aria-label="Fechar">×</button></div>
        <div className="loyalty-fields">
          <label>Nome do programa<input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80} placeholder="Ex.: Clube Milene" /></label>
          <label>Descrição curta<input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} placeholder="Como funciona o programa para suas clientes" /></label>
          <label>Visitas para liberar recompensa<select value={stamps} onChange={(e) => setStamps(Number(e.target.value))}>{Array.from({ length: 29 }, (_, i) => i + 2).map((n) => <option value={n} key={n}>{n} visitas</option>)}</select></label>
          <label>Nome do benefício<input value={rewardTitle} onChange={(e) => setRewardTitle(e.target.value)} required minLength={2} maxLength={100} placeholder="Ex.: Uma hidratação gratuita" /></label>
          <label className="loyalty-wide">Detalhes e condições do benefício<textarea value={rewardDescription} onChange={(e) => setRewardDescription(e.target.value)} maxLength={500} placeholder="Descreva o que está incluído e eventuais condições." /></label>
          <label>Validade após emissão (opcional)<select value={validity} onChange={(e) => setValidity(e.target.value)}><option value="">Sem validade definida</option><option value="30">30 dias</option><option value="60">60 dias</option><option value="90">90 dias</option><option value="180">180 dias</option><option value="365">365 dias</option></select></label>
        </div>
        <div className="loyalty-preview"><strong>Prévia para a cliente</strong><p>Ao completar <b>{stamps} visitas</b>, você recebe: <b>{rewardTitle.trim() || "seu benefício"}</b>. {validity ? "O benefício será válido por " + validity + " dias após a emissão." : "Sem prazo de validade definido."}</p></div>
        <p className="consent-hint">Defina um benefício que seu negócio consiga oferecer. A adesão será registrada separadamente, com ciência explícita da cliente.</p>
        <div className="customer-edit-actions"><button type="button" className="dashboard-secondary" onClick={() => setShowForm(false)}>Cancelar</button><button className="dashboard-primary" type="submit" disabled={busy}>{busy ? <><LoaderCircle className="spin" size={16} /> Salvando...</> : <>Salvar como rascunho <Plus size={16} /></>}</button></div>
      </form>}
    </section>
  );
}
