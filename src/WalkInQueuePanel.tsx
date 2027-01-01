import { useEffect, useMemo, useState } from "react";
import { Check, Clock3, RefreshCw, UserCheck, X } from "lucide-react";
import { getSupabaseClient } from "./lib/supabase";
import "./walk-in-queue.css";

type QueueRow = {
  id: string; customer_id: string; service_id: string; preferred_professional_id: string | null;
  assigned_professional_id: string | null; status: string; queue_date: string; position: number;
  checked_in_at: string; appointment_id: string | null; notes: string | null;
};
type Customer = { id: string; full_name: string };
type Service = { id: string; name: string; duration_minutes: number };
type Professional = { id: string; display_name: string; user_id: string | null };
type QueueDialog = "accept" | "decline" | null;
function dateInZone(timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return get("year") + "-" + get("month") + "-" + get("day");
}
function localDateTimeInput() {
  const value = new Date(Date.now() + 15 * 60_000);
  value.setMinutes(Math.ceil(value.getMinutes() / 15) * 15, 0, 0);
  return new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
function timeLabel(value: string, timezone: string) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: timezone, hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}
function friendlyError(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (/walk_in_slot_unavailable|23P01|exclusion constraint/i.test(message)) return "Este horário foi ocupado. A fila continua aguardando; escolha outra faixa.";
  if (/walk_in_operator_required|42501/i.test(message)) return "Seu perfil não pode atribuir este atendimento a essa profissional.";
  if (/walk_in_queue_unavailable|P0002/i.test(message)) return "Este item já foi validado ou não está mais disponível.";
  if (/walk_in_same_day_required/i.test(message)) return "A fila de hoje só pode ser convertida em atendimento para hoje.";
  return message || "Não foi possível concluir a operação.";
}
export default function WalkInQueuePanel({ businessId, userId }: { businessId: string; userId: string }) {
  const [timezone, setTimezone] = useState("America/Sao_Paulo");
  const [role, setRole] = useState("");
  const [ownProfessionalId, setOwnProfessionalId] = useState("");
  const [rows, setRows] = useState<QueueRow[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [professionals, setProfessionals] = useState<Professional[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [justCheckedIn, setJustCheckedIn] = useState("");
  const [draggedId, setDraggedId] = useState("");
  const [dialog, setDialog] = useState<QueueDialog>(null);
  const [target, setTarget] = useState<QueueRow | null>(null);
  const [professionalId, setProfessionalId] = useState("");
  const [startsAt, setStartsAt] = useState(localDateTimeInput);
  const [reason, setReason] = useState("");
  const allowed = ["owner", "admin", "manager", "attendant", "professional"].includes(role);
  const selectableProfessionals = useMemo(
    () => role === "professional" ? professionals.filter((item) => item.id === ownProfessionalId) : professionals,
    [role, professionals, ownProfessionalId],
  );

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true); setError("");
      const supabase = getSupabaseClient();
      const [businessResult, memberResult, proResult] = await Promise.all([
        supabase.from("businesses").select("timezone").eq("id", businessId).single(),
        supabase.from("business_members").select("role").eq("business_id", businessId).eq("user_id", userId).single(),
        supabase.from("professionals").select("id,display_name,user_id").eq("business_id", businessId).eq("is_active", true).order("display_name"),
      ]);
      if (!active) return;
      const firstError = businessResult.error || memberResult.error || proResult.error;
      if (firstError) { setError(firstError.message); setLoading(false); return; }
      const zone = businessResult.data?.timezone || "America/Sao_Paulo";
      const memberRole = memberResult.data?.role || "";
      const own = (proResult.data ?? []).find((item) => item.user_id === userId)?.id ?? "";
      setTimezone(zone); setRole(memberRole); setOwnProfessionalId(own);
      if (!["owner", "admin", "manager", "attendant", "professional"].includes(memberRole)) {
        setRows([]); setLoading(false); return;
      }
      const queueResult = await supabase.from("walk_in_queue")
        .select("id,customer_id,service_id,preferred_professional_id,assigned_professional_id,status,queue_date,position,checked_in_at,appointment_id,notes")
        .eq("business_id", businessId).eq("queue_date", dateInZone(zone))
        .in("status", ["waiting_validation", "accepted", "in_service"]).order("position");
      if (!active) return;
      if (queueResult.error) { setError(queueResult.error.message); setLoading(false); return; }
      const [customerResult, serviceResult] = await Promise.all([
        supabase.from("customers").select("id,full_name").eq("business_id", businessId),
        supabase.from("services").select("id,name,duration_minutes").eq("business_id", businessId),
      ]);
      if (!active) return;
      if (customerResult.error || serviceResult.error) {
        setError(customerResult.error?.message || serviceResult.error?.message || "Não foi possível carregar a fila.");
        setLoading(false); return;
      }
      setRows(queueResult.data ?? []);
      setCustomers(customerResult.data ?? []);
      setServices(serviceResult.data ?? []);
      setProfessionals(proResult.data ?? []);
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, [businessId, userId, refreshKey]);

  function openAccept(row: QueueRow) {
    setTarget(row); setProfessionalId(role === "professional" ? ownProfessionalId : row.preferred_professional_id || professionals[0]?.id || "");
    setStartsAt(localDateTimeInput()); setReason(""); setError(""); setDialog("accept");
  }
  function openDecline(row: QueueRow) {
    setTarget(row); setReason(""); setError(""); setDialog("decline");
  }
  async function accept() {
    if (!target || !professionalId || !startsAt) return;
    const date = new Date(startsAt);
    if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) { setError("Escolha um horário futuro."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      const { error: actionError } = await getSupabaseClient().rpc("staff_accept_walk_in_queue", {
        p_business_id: businessId, p_queue_id: target.id, p_professional_id: professionalId,
        p_starts_at: date.toISOString(), p_customer_notes: null,
      });
      if (actionError) throw actionError;
      setJustCheckedIn(target.id);
      window.dispatchEvent(new Event("zorvia:agenda-refresh"));
      setDialog(null); setTarget(null); setNotice("Check-in validado. O atendimento foi criado na agenda e a ocupação reservada.");
      setRefreshKey((value) => value + 1);
    } catch (actionError) { setError(friendlyError(actionError)); }
    finally { setBusy(false); }
  }
  async function decline() {
    if (!target || reason.trim().length < 3) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const { error: actionError } = await getSupabaseClient().rpc("staff_decline_walk_in_queue", {
        p_business_id: businessId, p_queue_id: target.id, p_reason: reason.trim(),
      });
      if (actionError) throw actionError;
      setDialog(null); setTarget(null); setNotice("Entrada recusada. O histórico do check-in foi preservado.");
      setRefreshKey((value) => value + 1);
    } catch (actionError) { setError(friendlyError(actionError)); }
    finally { setBusy(false); }
  }

  if (!loading && !allowed) return null;
  if (role === "professional" && !ownProfessionalId && !loading) return <section className="walkin-panel"><div className="walkin-empty">Seu usuário ainda não está vinculado a um cadastro de profissional deste estabelecimento.</div></section>;

  return <section className="walkin-panel" id="fila-balcao">
    <div className="walkin-heading">
      <div><span className="auth-kicker">OPERAÇÃO • CHECK-IN</span><h2>Fila de balcão</h2><p>Valide a chegada, atribua uma profissional e transforme o check-in em atendimento na agenda.</p></div>
      <button type="button" className="agenda-button secondary" onClick={() => setRefreshKey((value) => value + 1)} disabled={loading}><RefreshCw size={15}/> Atualizar</button>
    </div>
    {error && <div className="form-alert error" role="alert">{error}</div>}
    {notice && <div className="form-alert success" role="status">{notice}</div>}
    {!loading && rows.some((row) => row.status === "waiting_validation") && <button type="button" className="walkin-call-next" onClick={() => openAccept(rows.find((row) => row.status === "waiting_validation")!)} disabled={busy}><UserCheck size={15}/> Chamar próximo <span>#{rows.find((row) => row.status === "waiting_validation")?.position}</span></button>}
    {loading ? <div className="walkin-skeleton"><i/><i/><i/></div> :
      rows.length === 0 ? <div className="walkin-empty">Nenhum check-in aguardando hoje. Quando uma cliente escanear o QR, ela aparecerá aqui.</div> :
      <div className="walkin-list">{rows.map((row) => {
        const customer = customers.find((item) => item.id === row.customer_id);
        const service = services.find((item) => item.id === row.service_id);
        const preferred = professionals.find((item) => item.id === row.preferred_professional_id);
        const assigned = professionals.find((item) => item.id === row.assigned_professional_id);
        return <article className={`walkin-item${justCheckedIn === row.id ? " just-checked-in" : ""}${draggedId === row.id ? " is-dragging" : ""}`} key={row.id} draggable onDragStart={(event) => { setDraggedId(row.id); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", row.id); }} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); const sourceId = event.dataTransfer.getData("text/plain") || draggedId; if (sourceId && sourceId !== row.id) { setRows((current) => { const next = [...current]; const from = next.findIndex((item) => item.id === sourceId); const to = next.findIndex((item) => item.id === row.id); if (from < 0 || to < 0) return current; const [moved] = next.splice(from, 1); next.splice(to, 0, moved); return next; }); setNotice("Ordem visual ajustada nesta sessão. A posição operacional permanece definida pelo check-in."); } setDraggedId(""); }} onDragEnd={() => setDraggedId("")}>
          <div className="walkin-position">{justCheckedIn === row.id ? <Check className="walkin-check-draw" size={19}/> : `#${row.position}`}</div>
          <div className="walkin-main"><strong>{customer?.full_name || "Cliente"}</strong><span>{service?.name || "Serviço"}{service ? " · " + service.duration_minutes + " min" : ""}</span><small>Check-in às {timeLabel(row.checked_in_at, timezone)}{preferred ? " · Prefere " + preferred.display_name : ""}</small></div>
          <div className="walkin-state">{row.status === "waiting_validation" ? "Aguardando validação" : row.status === "accepted" ? "Na agenda" : "Em atendimento"}{assigned ? <small>{assigned.display_name}</small> : null}</div>
          {row.status === "waiting_validation" && <div className="walkin-actions"><button type="button" onClick={() => openAccept(row)} disabled={busy}><UserCheck size={15}/> Validar e atribuir</button><button type="button" className="walkin-decline" onClick={() => openDecline(row)} disabled={busy}><X size={15}/> Recusar</button></div>}
          {row.status === "accepted" && <a className="walkin-agenda-link" href="#agenda"><Check size={15}/> Ver na agenda</a>}
        </article>;
      })}</div>}
    {dialog && target && <div className="walkin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setDialog(null); }}>
      <section className="walkin-modal" role="dialog" aria-modal="true" aria-labelledby="walkin-dialog-title">
        <div className="walkin-modal-head"><div><span className="auth-kicker">FILA • A5</span><h3 id="walkin-dialog-title">{dialog === "accept" ? "Validar e atribuir atendimento" : "Recusar check-in"}</h3></div><button type="button" aria-label="Fechar" onClick={() => !busy && setDialog(null)}><X size={18}/></button></div>
        <p className="walkin-modal-customer">{customers.find((item) => item.id === target.customer_id)?.full_name || "Cliente"} · {services.find((item) => item.id === target.service_id)?.name || "Serviço"}</p>
        {dialog === "accept" ? <>
          <label>Profissional<select value={professionalId} onChange={(event) => setProfessionalId(event.target.value)} required><option value="">Selecione</option>{selectableProfessionals.map((item) => <option key={item.id} value={item.id}>{item.display_name}</option>)}</select></label>
          <label>Horário de início<input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} required/></label>
          <p className="walkin-modal-hint"><Clock3 size={14}/> A duração vem do serviço. O banco rejeita horários que conflitem com atendimento ou bloqueio.</p>
          <button type="button" className="agenda-button" onClick={() => void accept()} disabled={busy || !professionalId}>{busy ? "Confirmando..." : "Confirmar e criar na agenda"}</button>
        </> : <>
          <label>Motivo<textarea value={reason} onChange={(event) => setReason(event.target.value)} minLength={3} maxLength={500} required placeholder="Informe o motivo para manter o histórico."/></label>
          <button type="button" className="agenda-button danger-fill" onClick={() => void decline()} disabled={busy || reason.trim().length < 3}>{busy ? "Salvando..." : "Confirmar recusa"}</button>
        </>}
        {error && <div className="form-alert error" role="alert">{error}</div>}
      </section>
    </div>}
  </section>;
}
