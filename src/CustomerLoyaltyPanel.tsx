import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Eye, EyeOff, Gift, LoaderCircle, Sparkles, Ticket } from "lucide-react";
import { getSupabaseClient } from "./lib/supabase";
import { callLoyaltyCardAccess } from "./lib/loyalty-card-api";
import "./customer-loyalty.css";

type Program = { id: string; name: string; status: "draft" | "active" | "paused" | "ended"; stamps_required: number; reward_title: string };
type Membership = { id: string; status: "active" | "withdrawn"; joined_at: string; consent_method: string };
type Reward = { id: string; title_snapshot: string; description_snapshot: string | null; status: "available" | "redeemed" | "expired" | "revoked"; issued_at: string; expires_at: string | null };
type LedgerEvent = { id: string; event_type: string; quantity: number; created_at: string; metadata: Record<string, unknown> };

export default function CustomerLoyaltyPanel({ businessId, businessName, customerId, customerName, refreshKey }: { businessId: string; businessName: string; customerId: string; customerName: string; refreshKey: number }) {
  const [program, setProgram] = useState<Program | null>(null);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [events, setEvents] = useState<LedgerEvent[]>([]);
  const [consent, setConsent] = useState(false);
  const [consentMethod, setConsentMethod] = useState("in_person");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [rewardToRedeem, setRewardToRedeem] = useState<string | null>(null);
  const [showClientPreview, setShowClientPreview] = useState(false);
  const [cardLink, setCardLink] = useState("");
  const [cardLinkBusy, setCardLinkBusy] = useState(false);
  const [cardLinkNotice, setCardLinkNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const supabase = getSupabaseClient();
    const { data: activeProgram, error: programError } = await supabase.from("loyalty_programs")
      .select("id,name,status,stamps_required,reward_title")
      .eq("business_id", businessId).in("status", ["active", "paused", "ended"]).order("activated_at", { ascending: false }).limit(1).maybeSingle();
    if (programError) { setError(programError.message); setLoading(false); return; }
    setProgram(activeProgram as Program | null);
    if (!activeProgram) { setMembership(null); setRewards([]); setEvents([]); setLoading(false); return; }
    const { data: member, error: memberError } = await supabase.from("loyalty_memberships")
      .select("id,status,joined_at,consent_method")
      .eq("business_id", businessId).eq("program_id", activeProgram.id).eq("customer_id", customerId).maybeSingle();
    if (memberError) { setError(memberError.message); setLoading(false); return; }
    setMembership(member as Membership | null);
    if (!member || member.status !== "active") { setRewards([]); setEvents([]); setLoading(false); return; }
    const [rewardResult, eventResult] = await Promise.all([
      supabase.from("loyalty_rewards").select("id,title_snapshot,description_snapshot,status,issued_at,expires_at")
        .eq("business_id", businessId).eq("membership_id", member.id).order("issued_at", { ascending: false }),
      supabase.from("loyalty_ledger").select("id,event_type,quantity,created_at,metadata")
        .eq("business_id", businessId).eq("membership_id", member.id).order("created_at", { ascending: false }),
    ]);
    if (rewardResult.error || eventResult.error) setError((rewardResult.error || eventResult.error)?.message ?? "Não foi possível carregar a fidelidade.");
    else { setRewards((rewardResult.data ?? []) as Reward[]); setEvents((eventResult.data ?? []) as LedgerEvent[]); }
    setLoading(false);
  }, [businessId, customerId]);

  useEffect(() => { void load(); }, [load, refreshKey]);

  const stampCount = useMemo(() => events.reduce((total, event) => {
    if (event.event_type === "stamp") return total + event.quantity;
    if (event.event_type === "reversal") return total - event.quantity;
    return total;
  }, 0), [events]);

  async function joinProgram() {
    if (!program || !consent) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const { error: joinError } = await getSupabaseClient().rpc("join_loyalty_program", {
        p_program_id: program.id, p_customer_id: customerId, p_customer_consent: true, p_consent_method: consentMethod,
      });
      if (joinError) throw joinError;
      setConsent(false);
      setNotice("Adesão registrada com ciência explícita da cliente.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível registrar a adesão."); }
    finally { setBusy(false); }
  }

  async function redeemReward(rewardId: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const { data, error: redeemError } = await getSupabaseClient().rpc("redeem_loyalty_reward", { p_reward_id: rewardId, p_notes: null });
      if (redeemError) throw redeemError;
      setNotice(data?.status === "redeemed" ? "Benefício marcado como resgatado." : "O benefício não está mais disponível.");
      setRewardToRedeem(null);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível resgatar o benefício."); }
    finally { setBusy(false); }
  }

  async function manageCardLink(action: "issue" | "revoke") {
    if (!membership) return;
    setCardLinkBusy(true); setError(""); setCardLinkNotice("");
    try {
      const data = await callLoyaltyCardAccess<{ token?: string; expiresAt?: string; revoked?: boolean }>({
        action, businessId, membershipId: membership.id,
      });
      if (action === "issue" && data?.token) {
        const url = `${window.location.origin}/cartao#${data.token}`;
        setCardLink(url);
        setCardLinkNotice("Link individual criado. Compartilhe somente com a cliente.");
      } else {
        setCardLink("");
        setCardLinkNotice("Acesso ao cartão revogado.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível gerenciar o acesso ao cartão.");
    } finally { setCardLinkBusy(false); }
  }

  async function copyCardLink() {
    if (!cardLink) return;
    try { await navigator.clipboard.writeText(cardLink); setCardLinkNotice("Link copiado. Envie diretamente à cliente."); }
    catch { setError("Não foi possível copiar automaticamente. Selecione e copie o link exibido."); }
  }

  const progress = program ? Math.min(100, Math.max(0, stampCount % program.stamps_required) / program.stamps_required * 100) : 0;
  const currentStamps = program ? Math.max(0, stampCount % program.stamps_required) : 0;

  return <section className="customer-loyalty">
    <div className="customer-loyalty-heading"><div><div className="auth-kicker"><Sparkles size={13} /> RELACIONAMENTO CONTÍNUO</div><h3><Gift size={17} /> Fidelidade de {customerName}</h3><p>Adesão, evolução e benefícios ficam registrados separadamente do histórico de atendimentos.</p></div></div>
    {error && <div className="form-alert error" role="alert">{error}</div>}
    {notice && <div className="form-alert success" role="status">{notice}</div>}
    {loading ? <div className="customer-loyalty-empty"><LoaderCircle className="spin" size={17} /> Consultando participação...</div>
      : !program ? <div className="customer-loyalty-empty">Não há programa de fidelidade ativo neste estabelecimento.</div>
      : !membership ? program.status === "active" ? <div className="customer-loyalty-join">
          <div><strong>{program.name}</strong><p>Complete {program.stamps_required} visitas qualificadas e receba: <b>{program.reward_title}</b>.</p></div>
          <label className="customer-loyalty-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /> A cliente recebeu as condições e concordou em participar do programa.</label>
          <label className="customer-loyalty-method">Como a ciência foi obtida<select value={consentMethod} onChange={(event) => setConsentMethod(event.target.value)}><option value="in_person">Presencialmente</option><option value="digital">Digitalmente</option><option value="verbal">Verbalmente</option></select></label>
          <button type="button" className="dashboard-primary" disabled={!consent || busy} onClick={() => void joinProgram()}>{busy ? "Registrando..." : "Registrar adesão da cliente"}</button>
        </div> : <div className="customer-loyalty-empty">O programa {program.status === "paused" ? "está pausado" : "foi encerrado"} e não aceita novas adesões. Benefícios de participações existentes continuam disponíveis no histórico.</div>
      : membership.status === "withdrawn" ? <div className="customer-loyalty-empty">Esta cliente retirou a adesão anteriormente. Uma nova adesão exige novo fluxo autorizado.</div>
      : <div className="customer-loyalty-content">
          {program.status !== "active" && <div className="customer-loyalty-empty">Programa {program.status === "paused" ? "pausado" : "encerrado"}. O histórico e os benefícios desta cliente foram preservados.</div>}
          <div className="customer-loyalty-progress"><div className="customer-loyalty-progress-top"><span><Ticket size={15} /> Progresso atual</span><strong>{currentStamps} de {program.stamps_required} visitas</strong></div><div className="customer-loyalty-track"><span style={{ width: progress + "%" }} /></div><small>{Math.floor(stampCount / program.stamps_required)} benefício(s) conquistado(s) no histórico total.</small></div>
          <div className="customer-loyalty-share">
            <div><strong>Compartilhar com a cliente</strong><small>Crie um link individual, válido por 90 dias e revogável pelo estabelecimento.</small></div>
            <div className="customer-loyalty-share-actions">
              <button type="button" className="dashboard-secondary" disabled={cardLinkBusy} onClick={() => void manageCardLink("issue")}>{cardLinkBusy ? "Gerando..." : "Gerar link seguro"}</button>
              <button type="button" className="dashboard-secondary" disabled={cardLinkBusy} onClick={() => void manageCardLink("revoke")}>Revogar acesso</button>
            </div>
            {cardLink && <div className="customer-loyalty-share-link"><input aria-label="Link do cartão da cliente" readOnly value={cardLink} onFocus={(event) => event.currentTarget.select()} /><button type="button" className="dashboard-primary" onClick={() => void copyCardLink()}>Copiar link</button></div>}
            {cardLinkNotice && <small className="customer-loyalty-share-notice" role="status">{cardLinkNotice}</small>}
            <small className="customer-loyalty-share-warning">Quem tiver o link poderá visualizar o cartão até a expiração ou revogação. Não compartilhe em grupos ou publicações.</small>
          </div>
          <div className="customer-loyalty-preview-toggle">
            <div><strong>Cartão digital da cliente</strong><small>Prévia de como a participação pode aparecer para ela.</small></div>
            <button type="button" className="dashboard-secondary" aria-expanded={showClientPreview} onClick={() => setShowClientPreview((value) => !value)}>{showClientPreview ? <><EyeOff size={15} /> Ocultar prévia</> : <><Eye size={15} /> Visualizar cartão</>}</button>
          </div>
          {showClientPreview && <section className="loyalty-client-card" aria-label="Prévia do cartão digital da cliente">
            <div className="loyalty-client-card-top"><span className="loyalty-client-brand">ZORVIA <i>×</i> {businessName}</span><span className="loyalty-client-chip">FIDELIDADE</span></div>
            <div className="loyalty-client-greeting"><small>SEU CARTÃO DE FIDELIDADE</small><h4>{customerName.split(" ")[0]}, seu próximo benefício está mais perto.</h4><p>{program.name}</p></div>
            <div className="loyalty-client-stamps" aria-label={`${currentStamps} de ${program.stamps_required} carimbos no ciclo atual`}>
              {Array.from({ length: program.stamps_required }, (_, index) => <span className={index < currentStamps ? "is-earned" : ""} key={index}>{index < currentStamps ? <CheckCircle2 size={18} /> : <Ticket size={17} />}</span>)}
            </div>
            <div className="loyalty-client-card-progress"><div><span>SEU PROGRESSO</span><strong>{currentStamps}/{program.stamps_required}</strong></div><div className="loyalty-client-track"><span style={{ width: progress + "%" }} /></div></div>
            <div className="loyalty-client-prize"><span className="loyalty-client-prize-icon"><Gift size={18} /></span><div><small>SEU PRÓXIMO BENEFÍCIO</small><strong>{program.reward_title}</strong></div><Sparkles size={17} /></div>
            <p className="loyalty-client-footnote">Cada visita qualificada aproxima você de uma nova conquista. Consulte o estabelecimento para conhecer as condições.</p>
          </section>}
          <div className="customer-loyalty-rewards"><strong>Benefícios</strong>{rewards.length ? rewards.map((reward) => <article className="customer-loyalty-reward" key={reward.id}><div><b>{reward.title_snapshot}</b><small>{reward.status === "available" ? "Disponível" : reward.status === "redeemed" ? "Resgatado" : reward.status === "expired" ? "Expirado" : "Revogado"}{reward.expires_at ? " • válido até " + new Intl.DateTimeFormat("pt-BR").format(new Date(reward.expires_at)) : ""}</small>{reward.description_snapshot && <small>{reward.description_snapshot}</small>}</div>{reward.status === "available" && <button type="button" className="dashboard-secondary" disabled={busy} onClick={() => setRewardToRedeem(reward.id)}>Registrar resgate</button>}</article>) : <p className="customer-loyalty-muted">Nenhum benefício emitido até agora.</p>}</div>
          <div className="customer-loyalty-events"><strong>Atividade recente</strong>{events.slice(0, 6).map((event) => <div key={event.id}><span>{event.event_type === "stamp" ? "Visita contabilizada" : event.event_type === "reversal" ? "Estorno de carimbo" : event.event_type === "reward_issued" ? "Benefício conquistado" : event.event_type === "reward_redeemed" ? "Benefício resgatado" : event.event_type}</span><small>{new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(event.created_at))}</small></div>)}</div>
          <p className="customer-loyalty-muted"><CheckCircle2 size={14} /> Participação registrada em {new Intl.DateTimeFormat("pt-BR").format(new Date(membership.joined_at))}. Carimbos são gerados por atendimentos registrados após a adesão.</p>
        </div>}
    {rewardToRedeem && <div className="customer-loyalty-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setRewardToRedeem(null); }}>
      <section className="customer-loyalty-dialog" role="dialog" aria-modal="true" aria-labelledby="loyalty-redemption-title" aria-describedby="loyalty-redemption-description">
        <div className="auth-kicker"><Gift size={13} /> CONFIRMAÇÃO DE BENEFÍCIO</div>
        <h4 id="loyalty-redemption-title">Confirmar resgate?</h4>
        <p id="loyalty-redemption-description">Confirme somente depois que a cliente receber o benefício. Este registro ficará no histórico e não poderá ser desfeito.</p>
        <div className="customer-loyalty-dialog-actions">
          <button type="button" className="dashboard-secondary" disabled={busy} onClick={() => setRewardToRedeem(null)}>Voltar</button>
          <button type="button" className="dashboard-primary" disabled={busy} onClick={() => void redeemReward(rewardToRedeem)}>{busy ? "Registrando..." : "Confirmar resgate"}</button>
        </div>
      </section>
    </div>}
  </section>;
}
