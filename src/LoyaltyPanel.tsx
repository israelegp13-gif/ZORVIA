import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowUpRight, CalendarClock, Check, CheckCircle2, Clock3, Gift, Heart, LoaderCircle, MessageCircle, Pause, Play, Plus, RefreshCw, ShieldCheck, Sparkles, Ticket, TrendingUp, Users } from "lucide-react";
import { getSupabaseClient } from "./lib/supabase";
import "./loyalty.css";

type LoyaltyProgram = {
  id: string; business_id: string; name: string; description: string | null;
  status: "draft" | "active" | "paused" | "ended"; stamps_required: number;
  reward_title: string; reward_description: string | null; validity_days: number | null;
  activated_at: string | null; created_at: string;
};
type MembershipRow = { id: string; customer_id: string; joined_at: string };
type CustomerRow = { id: string; full_name: string; phone: string | null; communication_consent: boolean };
type LedgerRow = { id: string; membership_id: string; customer_id: string; event_type: string; quantity: number; created_at: string; reverses_entry_id: string | null };
type VisitRow = { customer_id: string; occurred_at: string; reversed_at: string | null };
type MemberInsight = {
  membershipId: string; customerId: string; name: string; phone: string | null;
  communicationConsent: boolean; joinedAt: string; stamps: number; currentStamps: number;
  remaining: number; lastVisitAt: string | null; daysSinceVisit: number | null;
};
type LoyaltyPulse = { participants: number; available: number; redeemed: number; stampsWeek: number; redeemedWeek: number; returningWeek: number };
const emptyPulse: LoyaltyPulse = { participants: 0, available: 0, redeemed: 0, stampsWeek: 0, redeemedWeek: 0, returningWeek: 0 };
const DAY = 24 * 60 * 60 * 1000;
const STALE_AFTER_DAYS = 14;

async function fetchAllPages<T>(fetchPage: (from: number, to: number) => Promise<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await fetchPage(from, from + 999);
    if (error) throw new Error(error.message);
    const page = data ?? [];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}
function chunks<T>(items: T[], size = 100): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size));
  return result;
}
function daysAgo(date: string, now: number) {
  return Math.max(0, Math.floor((now - new Date(date).getTime()) / DAY));
}
function whatsappHref(phone: string | null, name: string, message: string) {
  const digits = (phone ?? "").replace(/\\D/g, "");
  if (digits.length < 10) return null;
  const international = digits.startsWith("55") ? digits : "55" + digits;
  return `https://wa.me/${international}?text=${encodeURIComponent(message.replace("{nome}", name.split(" ")[0]))}`;
}
function dateLabel(value: string) {
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(new Date(value));
}
function firstName(value: string) { return value.trim().split(/\\s+/)[0] || "Cliente"; }

export default function LoyaltyPanel({ businessId, businessName }: { businessId: string; businessName: string }) {
  const [program, setProgram] = useState<LoyaltyProgram | null>(null);
  const [pulse, setPulse] = useState(emptyPulse);
  const [members, setMembers] = useState<MemberInsight[]>([]);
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
    try {
      const supabase = getSupabaseClient();
      const { data: programData, error: programError } = await supabase.from("loyalty_programs")
        .select("id,business_id,name,description,status,stamps_required,reward_title,reward_description,validity_days,activated_at,created_at")
        .eq("business_id", businessId).in("status", ["draft", "active", "paused"])
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (programError) throw programError;
      const activeProgram = programData as LoyaltyProgram | null;
      setProgram(activeProgram);
      if (!activeProgram) {
        setMembers([]);
        setPulse(emptyPulse);
        setLoading(false);
        return;
      }

      const [membershipRows, availableResult, redeemedResult, ledgerRows] = await Promise.all([
        fetchAllPages<MembershipRow>((from, to) => supabase.from("loyalty_memberships")
          .select("id,customer_id,joined_at").eq("business_id", businessId)
          .eq("program_id", activeProgram.id).eq("status", "active").order("joined_at", { ascending: false }).range(from, to)),
        supabase.from("loyalty_rewards").select("id", { count: "exact", head: true })
          .eq("business_id", businessId).eq("program_id", activeProgram.id).eq("status", "available"),
        supabase.from("loyalty_rewards").select("id", { count: "exact", head: true })
          .eq("business_id", businessId).eq("program_id", activeProgram.id).eq("status", "redeemed"),
        fetchAllPages<LedgerRow>((from, to) => supabase.from("loyalty_ledger")
          .select("id,membership_id,customer_id,event_type,quantity,created_at,reverses_entry_id")
          .eq("business_id", businessId).eq("program_id", activeProgram.id).order("created_at", { ascending: true }).range(from, to)),
      ]);
      if (availableResult.error) throw availableResult.error;
      if (redeemedResult.error) throw redeemedResult.error;

      const customerIds = [...new Set(membershipRows.map((row) => row.customer_id))];
      const idChunks = chunks(customerIds);
      const [customerGroups, visitGroups] = await Promise.all([
        Promise.all(idChunks.map((ids) => fetchAllPages<CustomerRow>((from, to) => supabase.from("customers")
          .select("id,full_name,phone,communication_consent").eq("business_id", businessId).in("id", ids).range(from, to)))),
        Promise.all(idChunks.map((ids) => fetchAllPages<VisitRow>((from, to) => supabase.from("customer_visits")
          .select("customer_id,occurred_at,reversed_at").eq("business_id", businessId).in("customer_id", ids)
          .is("reversed_at", null).order("occurred_at", { ascending: false }).range(from, to)))),
      ]);
      const customerRows = customerGroups.flat();
      const visitRows = visitGroups.flat();
      const customerById = new Map(customerRows.map((row) => [row.id, row]));
      const reversedStampIds = new Set(ledgerRows.filter((row) => row.event_type === "reversal" && row.reverses_entry_id).map((row) => row.reverses_entry_id));
      const ledgerByMember = new Map<string, LedgerRow[]>();
      for (const row of ledgerRows) {
        const list = ledgerByMember.get(row.membership_id) ?? [];
        list.push(row);
        ledgerByMember.set(row.membership_id, list);
      }
      const latestVisitByCustomer = new Map<string, string>();
      const previousVisitBeforeWeek = new Set<string>();
      const weekStart = Date.now() - 7 * DAY;
      const weekVisitCustomers = new Set<string>();
      for (const visit of visitRows) {
        const visitTime = new Date(visit.occurred_at).getTime();
        if (!latestVisitByCustomer.has(visit.customer_id)) latestVisitByCustomer.set(visit.customer_id, visit.occurred_at);
        if (visitTime >= weekStart) weekVisitCustomers.add(visit.customer_id);
        else previousVisitBeforeWeek.add(visit.customer_id);
      }
      const returningWeek = [...weekVisitCustomers].filter((id) => previousVisitBeforeWeek.has(id)).length;
      const now = Date.now();
      const insights: MemberInsight[] = membershipRows.flatMap((membership) => {
        const customer = customerById.get(membership.customer_id);
        if (!customer) return [];
        const entries = ledgerByMember.get(membership.id) ?? [];
        const netStamps = entries.reduce((total, row) => {
          if (row.event_type === "stamp" && !reversedStampIds.has(row.id)) return total + row.quantity;
          if (row.event_type === "adjustment") return total + row.quantity;
          return total;
        }, 0);
        const currentStamps = Math.max(0, netStamps % activeProgram.stamps_required);
        const lastVisitAt = latestVisitByCustomer.get(customer.id) ?? null;
        return [{
          membershipId: membership.id, customerId: customer.id, name: customer.full_name,
          phone: customer.phone, communicationConsent: customer.communication_consent,
          joinedAt: membership.joined_at, stamps: Math.max(0, netStamps), currentStamps,
          remaining: activeProgram.stamps_required - currentStamps,
          lastVisitAt, daysSinceVisit: lastVisitAt ? daysAgo(lastVisitAt, now) : null,
        }];
      });
      const stampEntriesWeek = ledgerRows.filter((row) => row.event_type === "stamp" &&
        new Date(row.created_at).getTime() >= weekStart && !reversedStampIds.has(row.id));
      const redeemedEntriesWeek = ledgerRows.filter((row) => row.event_type === "reward_redeemed" &&
        new Date(row.created_at).getTime() >= weekStart);
      setMembers(insights);
      setPulse({
        participants: membershipRows.length,
        available: availableResult.count ?? 0,
        redeemed: redeemedResult.count ?? 0,
        stampsWeek: stampEntriesWeek.reduce((total, row) => total + row.quantity, 0),
        redeemedWeek: redeemedEntriesWeek.reduce((total, row) => total + row.quantity, 0),
        returningWeek,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível carregar os dados da fidelidade.");
    } finally { setLoading(false); }
  }, [businessId]);

  useEffect(() => { void load(); }, [load]);

  const nearReward = useMemo(() => members
    .filter((member) => member.currentStamps > 0 && member.remaining <= 2)
    .sort((a, b) => a.remaining - b.remaining || b.currentStamps - a.currentStamps), [members]);
  const oneAway = nearReward.filter((member) => member.remaining === 1).length;
  const dormant = useMemo(() => members
    .filter((member) => member.daysSinceVisit !== null && member.daysSinceVisit >= STALE_AFTER_DAYS)
    .sort((a, b) => (b.daysSinceVisit ?? 0) - (a.daysSinceVisit ?? 0)), [members]);
  const featuredMember = useMemo(() => [...members].sort((a, b) =>
    b.currentStamps - a.currentStamps || (a.daysSinceVisit ?? Number.MAX_SAFE_INTEGER) - (b.daysSinceVisit ?? Number.MAX_SAFE_INTEGER))[0], [members]);

  async function createProgram(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      const { data, error: rpcError } = await getSupabaseClient().rpc("create_loyalty_program", {
        p_business_id: businessId, p_name: name.trim(), p_description: description.trim() || null,
        p_stamps_required: stamps, p_reward_title: rewardTitle.trim(),
        p_reward_description: rewardDescription.trim() || null, p_validity_days: validity ? Number(validity) : null,
      });
      if (rpcError) throw rpcError;
      if (!data) throw new Error("O programa não retornou uma identificação válida.");
      setShowForm(false);
      setNotice("Programa criado como rascunho. Revise as regras antes de ativar.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível criar o programa."); }
    finally { setBusy(false); }
  }

  async function changeStatus(next: "active" | "paused") {
    if (!program) return;
    const message = next === "active"
      ? "Ativar o programa? Somente atendimentos registrados após a ativação e com adesão válida poderão gerar carimbos."
      : "Pausar o programa? Novos carimbos serão interrompidos, mas recompensas já emitidas continuarão preservadas.";
    if (!window.confirm(message)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const { error: rpcError } = await getSupabaseClient().rpc("set_loyalty_program_status", { p_program_id: program.id, p_status: next });
      if (rpcError) throw rpcError;
      setNotice(next === "active" ? "Programa ativado." : "Programa pausado. O histórico foi preservado.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível alterar o status."); }
    finally { setBusy(false); }
  }

  function contactHref(member: MemberInsight, reason: "near" | "dormant") {
    if (!member.communicationConsent || !member.phone) return null;
    const message = reason === "near"
      ? `Oi, {nome}! Você está a ${member.remaining} ${member.remaining === 1 ? "carimbo" : "carimbos"} de conquistar ${program?.reward_title ?? "seu benefício"}. Quando quiser, posso te ajudar a encontrar um horário. 💜`
      : `Oi, {nome}! Faz ${member.daysSinceVisit} dias desde sua última visita. Sentimos sua falta e será um prazer te receber novamente. Quer ver um horário? 💜`;
    return whatsappHref(member.phone, member.name, message);
  }

  const statusLabel = program?.status === "active" ? "Ativo" : program?.status === "paused" ? "Pausado" : "Rascunho";

  return (
    <section className="loyalty-panel" id="fidelidade">
      <header className="loyalty-heading">
        <div>
          <div className="auth-kicker"><Sparkles size={13} /> RELACIONAMENTO CONTÍNUO</div>
          <h2>Fidelidade que faz voltar.</h2>
          <p>Transforme cada visita em um motivo real para a próxima — com benefícios claros e relacionamento no tempo certo.</p>
        </div>
        {program && <button type="button" className="dashboard-secondary loyalty-refresh" onClick={() => void load()} disabled={loading}><RefreshCw size={14} /> Atualizar</button>}
      </header>

      {error && <div className="form-alert error" role="alert">{error}</div>}
      {notice && <div className="form-alert success" role="status">{notice}</div>}

      {loading ? <div className="loyalty-loading"><LoaderCircle className="spin" size={18} /> Consultando programa e relacionamento...</div> : program ? (
        <>
          <section className="loyalty-hero">
            <div className="loyalty-hero-copy">
              <div className="loyalty-hero-top"><span className="loyalty-eyebrow"><Sparkles size={13} /> SEU PROGRAMA EM MOVIMENTO</span><span className={"loyalty-status " + program.status}>{statusLabel}</span></div>
              <h3>{program.reward_title}</h3>
              <p>{program.reward_description || program.description || "Um benefício definido pelo seu estabelecimento para reconhecer quem volta."}</p>
              <div className="loyalty-hero-rule"><span><Ticket size={15} /> Meta de <strong>{program.stamps_required} carimbos</strong></span><span className="loyalty-hero-divider" /><span><Gift size={15} /> {pulse.participants} participantes ativos</span></div>
            </div>
            <div className="loyalty-hero-highlight">
              <span>QUASE LÁ</span><strong>{oneAway}</strong><small>{oneAway === 1 ? "cliente a 1 carimbo do prêmio" : "clientes a 1 carimbo do prêmio"}</small>
              <div className="loyalty-hero-sparkle"><Sparkles size={24} /></div>
            </div>
          </section>

          <div className="loyalty-live-grid">
            <section className="loyalty-live-card">
              <div className="loyalty-section-heading"><div><span className="loyalty-eyebrow">EXPERIÊNCIA DA CLIENTE</span><h3>O cartão vivo</h3></div><span className="loyalty-live-indicator"><i /> AO VIVO</span></div>
              {featuredMember ? <>
                <div className="loyalty-client-card">
                  <div className="loyalty-client-card-top"><span className="loyalty-client-brand">ZORVIA <i>×</i> {businessName}</span><span className="loyalty-client-chip">FIDELIDADE</span></div>
                  <div className="loyalty-client-greeting"><small>CARTÃO DE {firstName(featuredMember.name).toLocaleUpperCase("pt-BR")}</small><h4>{firstName(featuredMember.name)}, seu próximo benefício está mais perto.</h4><p>{program.name}</p></div>
                  <div className="loyalty-client-stamps" aria-label={`${featuredMember.currentStamps} de ${program.stamps_required} carimbos`}>
                    {Array.from({ length: program.stamps_required }, (_, index) => <span className={index < featuredMember.currentStamps ? "is-earned" : ""} key={index}>{index < featuredMember.currentStamps ? <Check size={17} /> : <Ticket size={15} />}</span>)}
                  </div>
                  <div className="loyalty-client-card-progress"><div><span>SEU PROGRESSO</span><strong>{featuredMember.currentStamps}/{program.stamps_required}</strong></div><div className="loyalty-client-track"><span style={{ width: (featuredMember.currentStamps / program.stamps_required * 100) + "%" }} /></div></div>
                  <div className="loyalty-client-prize"><span className="loyalty-client-prize-icon"><Gift size={17} /></span><div><small>SEU PRÓXIMO BENEFÍCIO</small><strong>{program.reward_title}</strong></div><Sparkles size={16} /></div>
                </div>
                <p className="loyalty-card-caption">Prévia com o progresso real de {featuredMember.name}. O cartão individual continua acessível pelo perfil da cliente.</p>
              </> : <div className="loyalty-card-empty"><Gift size={22} /><strong>O primeiro cartão está esperando.</strong><p>Quando uma cliente aderir e receber carimbos, a prévia aparece aqui com o progresso real.</p></div>}
            </section>

            <section className="loyalty-pulse-card">
              <div className="loyalty-section-heading"><div><span className="loyalty-eyebrow">ÚLTIMOS 7 DIAS</span><h3>Pulso da fidelidade</h3></div><TrendingUp size={18} /></div>
              <div className="loyalty-pulse-stat"><span className="loyalty-pulse-icon"><Ticket size={16} /></span><div><strong>{pulse.stampsWeek}</strong><small>Carimbos registrados</small></div><span className="loyalty-pulse-period">7 dias</span></div>
              <div className="loyalty-pulse-stat"><span className="loyalty-pulse-icon"><Gift size={16} /></span><div><strong>{pulse.redeemedWeek}</strong><small>Benefícios resgatados</small></div><span className="loyalty-pulse-period">7 dias</span></div>
              <div className="loyalty-pulse-stat"><span className="loyalty-pulse-icon"><Heart size={16} /></span><div><strong>{pulse.returningWeek}</strong><small>Clientes que voltaram</small></div><span className="loyalty-pulse-period">7 dias</span></div>
              <div className="loyalty-pulse-foot">Retorno = cliente com visita nos últimos 7 dias e ao menos uma visita anterior registrada.</div>
            </section>
          </div>

          <section className="loyalty-action-section">
            <div className="loyalty-section-heading"><div><span className="loyalty-eyebrow">RELACIONAMENTO NO TEMPO CERTO</span><h3>Quem merece um próximo passo</h3><p>Listas baseadas na adesão e no histórico real de visitas.</p></div></div>
            <div className="loyalty-action-grid">
              <div className="loyalty-action-list">
                <div className="loyalty-list-heading"><div><span className="loyalty-list-icon near"><Sparkles size={16} /></span><div><strong>Perto do prêmio</strong><small>{nearReward.length} clientes a até 2 carimbos</small></div></div><span className="loyalty-list-count">{nearReward.length}</span></div>
                {nearReward.length ? nearReward.slice(0, 6).map((member) => {
                  const href = contactHref(member, "near");
                  return <article className="loyalty-person-row" key={member.membershipId}>
                    <span className="loyalty-person-avatar">{firstName(member.name).slice(0, 1).toLocaleUpperCase("pt-BR")}</span>
                    <div className="loyalty-person-main"><strong>{member.name}</strong><small>{member.currentStamps}/{program.stamps_required} carimbos • faltam {member.remaining}</small></div>
                    {href ? <a className="loyalty-contact-button" href={href} target="_blank" rel="noopener noreferrer"><MessageCircle size={14} /> Chamar</a> : <span className="loyalty-no-contact">{member.communicationConsent ? "Sem telefone" : "Sem autorização"}</span>}
                  </article>;
                }) : <div className="loyalty-list-empty">Assim que alguém chegar aos dois últimos carimbos, a oportunidade aparece aqui.</div>}
              </div>
              <div className="loyalty-action-list">
                <div className="loyalty-list-heading"><div><span className="loyalty-list-icon dormant"><Clock3 size={16} /></span><div><strong>Sentindo sua falta</strong><small>Sem visita há {STALE_AFTER_DAYS}+ dias</small></div></div><span className="loyalty-list-count">{dormant.length}</span></div>
                {dormant.length ? dormant.slice(0, 6).map((member) => {
                  const href = contactHref(member, "dormant");
                  return <article className="loyalty-person-row" key={member.membershipId}>
                    <span className="loyalty-person-avatar dormant">{firstName(member.name).slice(0, 1).toLocaleUpperCase("pt-BR")}</span>
                    <div className="loyalty-person-main"><strong>{member.name}</strong><small>Última visita há {member.daysSinceVisit} dias</small></div>
                    {href ? <a className="loyalty-contact-button" href={href} target="_blank" rel="noopener noreferrer"><MessageCircle size={14} /> Chamar</a> : <span className="loyalty-no-contact">{member.communicationConsent ? "Sem telefone" : "Sem autorização"}</span>}
                  </article>;
                }) : <div className="loyalty-list-empty">Nenhuma participante está há {STALE_AFTER_DAYS} dias ou mais sem visita registrada.</div>}
              </div>
            </div>
            <p className="loyalty-contact-note"><ShieldCheck size={14} /> Chamar abre uma mensagem pré-preenchida no WhatsApp. Nada é enviado automaticamente; a equipe revisa e envia manualmente. Só aparece para clientes com autorização de comunicação e telefone cadastrado.</p>
          </section>

          <details className="loyalty-settings">
            <summary><span><CalendarClock size={16} /> Configuração do programa</span><span className="loyalty-settings-summary">{program.stamps_required} carimbos · {program.reward_title}</span></summary>
            <div className="loyalty-settings-body">
              <div className="loyalty-setting"><small>PROGRAMA</small><strong>{program.name}</strong><span>{program.description || "Sem descrição adicional."}</span></div>
              <div className="loyalty-setting"><small>META E BENEFÍCIO</small><strong>{program.stamps_required} carimbos → {program.reward_title}</strong><span>{program.reward_description || "Sem condições adicionais cadastradas."}</span></div>
              <div className="loyalty-setting"><small>VALIDADE</small><strong>{program.validity_days ? `${program.validity_days} dias após emissão` : "Sem validade definida"}</strong><span>Ativado: {program.activated_at ? dateLabel(program.activated_at) : "Ainda não ativado"}</span></div>
              <div className="loyalty-settings-actions">
                {program.status === "draft" || program.status === "paused" ? <button type="button" className="dashboard-primary" disabled={busy} onClick={() => void changeStatus("active")}><Play size={15} /> {busy ? "Aguarde..." : "Ativar programa"}</button> : null}
                {program.status === "active" ? <button type="button" className="dashboard-secondary" disabled={busy} onClick={() => void changeStatus("paused")}><Pause size={15} /> {busy ? "Aguarde..." : "Pausar programa"}</button> : null}
                <span className={"loyalty-status " + program.status}>{statusLabel}</span>
              </div>
            </div>
          </details>
          <p className="loyalty-footnote">Indicadores calculados a partir do ledger, das adesões e dos atendimentos deste estabelecimento. Estornos são descontados do progresso; somente participantes com ciência explícita entram nas listas.</p>
        </>
      ) : (
        <div className="loyalty-empty">
          <div className="loyalty-empty-icon"><Gift size={23} /></div>
          <h3>Seu programa começa com uma boa regra.</h3>
          <p>Defina a meta e o benefício. A participação de cada cliente será registrada separadamente, com ciência explícita.</p>
          <button type="button" className="dashboard-primary" onClick={() => setShowForm(true)}><Plus size={16} /> Criar primeiro programa</button>
        </div>
      )}

      {showForm && !program && <form className="loyalty-form" onSubmit={createProgram}>
        <div className="customer-form-heading"><div><div className="auth-kicker">CONFIGURAÇÃO INICIAL</div><h3>Uma regra simples, um motivo para voltar.</h3><p>O programa começa em rascunho. Você ativa depois de revisar.</p></div><button type="button" className="form-close" onClick={() => setShowForm(false)} aria-label="Fechar">×</button></div>
        <div className="loyalty-fields">
          <label>Nome do programa<input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80} placeholder="Ex.: Clube de beleza" /></label>
          <label>Carimbos para liberar o benefício<select value={stamps} onChange={(e) => setStamps(Number(e.target.value))}>{Array.from({ length: 29 }, (_, i) => i + 2).map((n) => <option value={n} key={n}>{n} carimbos</option>)}</select></label>
          <label className="loyalty-wide">Benefício oferecido<input value={rewardTitle} onChange={(e) => setRewardTitle(e.target.value)} required minLength={2} maxLength={100} placeholder="Ex.: Uma hidratação gratuita" /></label>
          <details className="loyalty-form-advanced"><summary>Detalhes opcionais e validade</summary><div className="loyalty-fields">
            <label>Descrição do programa<input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} placeholder="Como funciona para suas clientes" /></label>
            <label>Validade após emissão<select value={validity} onChange={(e) => setValidity(e.target.value)}><option value="">Sem validade definida</option><option value="30">30 dias</option><option value="60">60 dias</option><option value="90">90 dias</option><option value="180">180 dias</option><option value="365">365 dias</option></select></label>
            <label className="loyalty-wide">Condições do benefício<textarea value={rewardDescription} onChange={(e) => setRewardDescription(e.target.value)} maxLength={500} placeholder="Descreva o que está incluído e eventuais condições." /></label>
          </div></details>
        </div>
        <div className="loyalty-preview"><strong>Prévia para a cliente</strong><p>Ao completar <b>{stamps} carimbos</b>, você recebe: <b>{rewardTitle.trim() || "seu benefício"}</b>. {validity ? `O benefício será válido por ${validity} dias após a emissão.` : "Sem prazo de validade definido."}</p></div>
        <p className="consent-hint">A adesão é individual e exige ciência explícita da cliente. Cadastro não significa participação automática nem autorização de marketing.</p>
        <div className="customer-edit-actions"><button type="button" className="dashboard-secondary" onClick={() => setShowForm(false)}>Cancelar</button><button className="dashboard-primary" type="submit" disabled={busy}>{busy ? <><LoaderCircle className="spin" size={16} /> Salvando...</> : <>Salvar como rascunho <Plus size={16} /></>}</button></div>
      </form>}
    </section>
  );
}
