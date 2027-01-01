import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Check, ChevronLeft, ChevronRight, Clock3, Plus, RefreshCw, ShieldCheck, X } from "lucide-react";
import { getSupabaseClient } from "./lib/supabase";
import "./agenda.css";

type Service = { id: string; name: string; duration_minutes: number; price: number };
type Professional = { id: string; display_name: string };
type Customer = { id: string; full_name: string };
type Appointment = {
  id: string; customer_id: string; service_id: string; professional_id: string;
  starts_at: string; ends_at: string; status: string; service_name_snapshot: string;
  duration_minutes_snapshot: number; professional_name_snapshot: string; customer_notes: string | null;
};
type Block = { id: string; professional_id: string; starts_at: string; ends_at: string; block_reason: string | null };
type Dialog = "appointment" | "block" | "cancel" | null;

function dayKey(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const get = (key: string) => parts.find((part) => part.type === key)?.value ?? "";
  return get("year") + "-" + get("month") + "-" + get("day");
}
function addDays(day: string, amount: number) {
  const date = new Date(day + "T12:00:00");
  date.setDate(date.getDate() + amount);
  return dayKey(date, "UTC");
}
function mondayOf(day: string) {
  const date = new Date(day + "T12:00:00");
  const offset = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - offset);
  return dayKey(date, "UTC");
}
function zonedDateTimeToIso(day: string, time: string, timezone: string) {
  const values = day.split("-").map(Number);
  const clock = time.split(":").map(Number);
  const guess = Date.UTC(values[0], values[1] - 1, values[2], clock[0], clock[1]);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(guess));
  const get = (key: string) => Number(parts.find((part) => part.type === key)?.value ?? 0);
  const represented = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return new Date(guess - (represented - guess)).toISOString();
}
function timeLabel(value: string, timezone: string) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: timezone, hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}
function dateLabel(day: string) {
  return new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "short" }).format(new Date(day + "T12:00:00"));
}
function localInputTime(value: string, timezone: string) {
  return timeLabel(value, timezone);
}
function friendlyError(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (/agenda_slot_unavailable|23P01|exclusion constraint/i.test(message)) return "Esta faixa acabou de ser ocupada. Atualize a agenda e escolha outro horário.";
  if (/agenda_manager_required|42501/i.test(message)) return "Somente a proprietária ou administradora pode operar a agenda.";
  if (/agenda_appointment_unavailable|agenda_block_unavailable/i.test(message)) return "Este registro não está mais disponível para alteração.";
  return message || "Não foi possível concluir a operação.";
}

export default function AgendaPanel({ businessId, userId, onCompleted }: { businessId: string; userId: string; onCompleted?: () => void }) {
  const [view, setView] = useState<"day" | "week">("day");
  const [anchorDay, setAnchorDay] = useState(() => dayKey(new Date(), "America/Sao_Paulo"));
  const [timezone, setTimezone] = useState("America/Sao_Paulo");
  const [filterProfessional, setFilterProfessional] = useState("all");
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [professionals, setProfessionals] = useState<Professional[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [editing, setEditing] = useState<Appointment | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Appointment | null>(null);
  const [customerId, setCustomerId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [professionalId, setProfessionalId] = useState("");
  const [appointmentDay, setAppointmentDay] = useState(anchorDay);
  const [appointmentTime, setAppointmentTime] = useState("09:00");
  const [notes, setNotes] = useState("");
  const [blockDay, setBlockDay] = useState(anchorDay);
  const [blockStart, setBlockStart] = useState("12:00");
  const [blockEnd, setBlockEnd] = useState("13:00");
  const [blockReason, setBlockReason] = useState("");
  const [cancelReason, setCancelReason] = useState("");

  const firstDay = view === "week" ? mondayOf(anchorDay) : anchorDay;
  const days = useMemo(() => Array.from({ length: view === "week" ? 7 : 1 }, (_, index) => addDays(firstDay, index)), [firstDay, view]);
  const weekStart = mondayOf(anchorDay);
  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)), [weekStart]);
  const rangeStart = zonedDateTimeToIso(weekStart, "00:00", timezone);
  const rangeEnd = zonedDateTimeToIso(addDays(weekStart, 7), "00:00", timezone);
  const visibleProfessionals = professionals.filter((professional) => filterProfessional === "all" || professional.id === filterProfessional);
  const todayKey = dayKey(new Date(), timezone);
  const nextAppointment = appointments.filter((item) => item.status !== "cancelled" && new Date(item.ends_at).getTime() >= Date.now()).sort((left, right) => new Date(left.starts_at).getTime() - new Date(right.starts_at).getTime())[0] ?? null;
  const nextCustomer = nextAppointment ? customers.find((entry) => entry.id === nextAppointment.customer_id) : null;
  const weekCounts = weekDays.map((day) => appointments.filter((item) => dayKey(new Date(item.starts_at), timezone) === day && item.status !== "cancelled").length);
  const busiestDay = Math.max(1, ...weekCounts);

  useEffect(() => {
    const refreshAgenda = () => setRefreshKey((value) => value + 1);
    window.addEventListener("zorvia:agenda-refresh", refreshAgenda);
    return () => window.removeEventListener("zorvia:agenda-refresh", refreshAgenda);
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      const supabase = getSupabaseClient();
      const [businessResult, memberResult, serviceResult, professionalResult, customerResult, appointmentResult, blockResult] = await Promise.all([
        supabase.from("businesses").select("timezone").eq("id", businessId).single(),
        supabase.from("business_members").select("role").eq("business_id", businessId).eq("user_id", userId).single(),
        supabase.from("services").select("id,name,duration_minutes,price").eq("business_id", businessId).eq("is_active", true).order("name"),
        supabase.from("professionals").select("id,display_name").eq("business_id", businessId).eq("is_active", true).order("display_name"),
        supabase.from("customers").select("id,full_name").eq("business_id", businessId).order("full_name"),
        supabase.from("appointments").select("id,customer_id,service_id,professional_id,starts_at,ends_at,status,service_name_snapshot,duration_minutes_snapshot,professional_name_snapshot,customer_notes").eq("business_id", businessId).gte("starts_at", rangeStart).lt("starts_at", rangeEnd).order("starts_at"),
        supabase.from("calendar_reservations").select("id,professional_id,starts_at,ends_at,block_reason").eq("business_id", businessId).eq("reservation_type", "block").eq("status", "active").lt("starts_at", rangeEnd).gt("ends_at", rangeStart).order("starts_at"),
      ]);
      if (!active) return;
      const firstError = businessResult.error || memberResult.error || serviceResult.error || professionalResult.error || customerResult.error || appointmentResult.error || blockResult.error;
      if (firstError) {
        setError(firstError.message);
        setLoading(false);
        return;
      }
      setTimezone(businessResult.data?.timezone || "America/Sao_Paulo");
      setAuthorized(["owner", "admin"].includes(memberResult.data?.role ?? ""));
      setServices(serviceResult.data ?? []);
      setProfessionals(professionalResult.data ?? []);
      setCustomers(customerResult.data ?? []);
      setAppointments(appointmentResult.data ?? []);
      setBlocks(blockResult.data ?? []);
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, [businessId, userId, rangeStart, rangeEnd, refreshKey]);

  function openCreate(day: string, professional?: string) {
    setEditing(null); setError(""); setNotice("");
    setCustomerId(""); setServiceId(services[0]?.id ?? "");
    setProfessionalId(professional ?? (filterProfessional !== "all" ? filterProfessional : professionals[0]?.id ?? ""));
    setAppointmentDay(day); setAppointmentTime("09:00"); setNotes("");
    setDialog("appointment");
  }
  function openReschedule(appointment: Appointment) {
    setEditing(appointment); setError(""); setNotice("");
    setCustomerId(appointment.customer_id); setServiceId(appointment.service_id);
    setProfessionalId(appointment.professional_id);
    setAppointmentDay(dayKey(new Date(appointment.starts_at), timezone));
    setAppointmentTime(timeLabel(appointment.starts_at, timezone));
    setNotes(appointment.customer_notes ?? "");
    setDialog("appointment");
  }
  function openBlock(day: string, professional?: string) {
    setError(""); setNotice("");
    setProfessionalId(professional ?? (filterProfessional !== "all" ? filterProfessional : professionals[0]?.id ?? ""));
    setBlockDay(day); setBlockStart("12:00"); setBlockEnd("13:00"); setBlockReason("");
    setDialog("block");
  }
  function moveRange(direction: number) {
    setAnchorDay(addDays(anchorDay, direction * (view === "week" ? 7 : 1)));
  }

  async function saveAppointment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!customerId || !serviceId || !professionalId || !appointmentDay || !appointmentTime) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const supabase = getSupabaseClient();
      const startsAt = zonedDateTimeToIso(appointmentDay, appointmentTime, timezone);
      if (editing) {
        const { error: actionError } = await supabase.rpc("staff_reschedule_appointment", {
          p_business_id: businessId, p_appointment_id: editing.id, p_service_id: serviceId,
          p_professional_id: professionalId, p_starts_at: startsAt,
        });
        if (actionError) throw actionError;
        setNotice("Agendamento remarcado. Duração e ocupação foram atualizadas juntas.");
      } else {
        const { error: actionError } = await supabase.rpc("staff_create_appointment", {
          p_business_id: businessId, p_customer_id: customerId, p_service_id: serviceId,
          p_professional_id: professionalId, p_starts_at: startsAt, p_customer_notes: notes.trim() || null,
        });
        if (actionError) throw actionError;
        setNotice("Agendamento criado e horário reservado.");
      }
      setDialog(null); setEditing(null); setRefreshKey((value) => value + 1);
    } catch (actionError) { setError(friendlyError(actionError)); }
    finally { setBusy(false); }
  }

  async function saveBlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!professionalId || !blockDay || !blockStart || !blockEnd || !blockReason.trim()) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const { error: actionError } = await getSupabaseClient().rpc("staff_create_calendar_block", {
        p_business_id: businessId, p_professional_id: professionalId,
        p_starts_at: zonedDateTimeToIso(blockDay, blockStart, timezone),
        p_ends_at: zonedDateTimeToIso(blockDay, blockEnd, timezone), p_reason: blockReason.trim(),
      });
      if (actionError) throw actionError;
      setDialog(null); setNotice("Bloqueio registrado. A faixa já está protegida contra novos agendamentos.");
      setRefreshKey((value) => value + 1);
    } catch (actionError) { setError(friendlyError(actionError)); }
    finally { setBusy(false); }
  }

  async function cancelAppointment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cancelTarget || cancelReason.trim().length < 3) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const { error: actionError } = await getSupabaseClient().rpc("staff_cancel_appointment", {
        p_business_id: businessId, p_appointment_id: cancelTarget.id, p_reason: cancelReason.trim(),
      });
      if (actionError) throw actionError;
      setDialog(null); setCancelTarget(null); setCancelReason("");
      setNotice("Agendamento cancelado e horário liberado. O histórico foi preservado.");
      setRefreshKey((value) => value + 1);
    } catch (actionError) { setError(friendlyError(actionError)); }
    finally { setBusy(false); }
  }

  async function completeAppointment(appointment: Appointment) {
    setBusy(true); setError(""); setNotice("");
    try {
      const { data, error: actionError } = await getSupabaseClient().rpc("staff_complete_appointment", {
        p_business_id: businessId, p_appointment_id: appointment.id,
      });
      if (actionError) throw actionError;
      const loyaltyStatus = data?.loyalty?.status;
      setNotice(loyaltyStatus === "recorded"
        ? "Atendimento concluído. Visita registrada e fidelidade atualizada automaticamente."
        : "Atendimento concluído. Histórico registrado; nenhuma nova adesão elegível para carimbo.");
      setRefreshKey((value) => value + 1);
      onCompleted?.();
    } catch (actionError) { setError(friendlyError(actionError)); }
    finally { setBusy(false); }
  }

  async function releaseBlock(block: Block) {
    setBusy(true); setError(""); setNotice("");
    try {
      const { error: actionError } = await getSupabaseClient().rpc("staff_release_calendar_block", { p_business_id: businessId, p_block_id: block.id });
      if (actionError) throw actionError;
      setNotice("Bloqueio liberado.");
      setRefreshKey((value) => value + 1);
    } catch (actionError) { setError(friendlyError(actionError)); }
    finally { setBusy(false); }
  }

  function eventsFor(day: string, professional: string) {
    const appointmentEvents = appointments.filter((item) => item.professional_id === professional && dayKey(new Date(item.starts_at), timezone) === day)
      .map((item) => ({ id: item.id, type: "appointment" as const, starts_at: item.starts_at, ends_at: item.ends_at, appointment: item, block: null as Block | null }));
    const blockEvents = blocks.filter((item) => item.professional_id === professional && dayKey(new Date(item.starts_at), timezone) === day)
      .map((item) => ({ id: item.id, type: "block" as const, starts_at: item.starts_at, ends_at: item.ends_at, appointment: null as Appointment | null, block: item }));
    return [...appointmentEvents, ...blockEvents].sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());
  }

  if (!authorized && !loading && !error) return <section className="agenda-panel" id="agenda"><div className="agenda-denied"><ShieldCheck size={20}/><div><strong>Agenda administrativa</strong><span>O acesso é reservado à proprietária e administradoras do estabelecimento.</span></div></div></section>;

  return (
    <section className="agenda-panel" id="agenda">
      <div className="agenda-heading">
        <div><div className="auth-kicker">OPERAÇÃO • AGENDA</div><h2>Agenda do estabelecimento</h2><p>Organize horários, equipe e disponibilidade em um só lugar.</p></div>
        <div className="agenda-actions"><button type="button" className="agenda-button secondary" onClick={() => setRefreshKey((value) => value + 1)} disabled={loading}><RefreshCw size={15}/> Atualizar</button><button type="button" className="agenda-button" onClick={() => openCreate(anchorDay)}><Plus size={16}/> Novo agendamento</button></div>
      </div>
      {error && <div className="form-alert error" role="alert">{error}</div>}
      {notice && <div className="form-alert success" role="status">{notice}</div>}
      {!loading && <div className="agenda-week-strip" aria-label="Resumo de atendimentos da semana">{weekDays.map((day, index) => <button type="button" key={day} className={`agenda-week-day${day === anchorDay ? " selected" : ""}${day === todayKey ? " today" : ""}`} onClick={() => { setAnchorDay(day); setView("day"); }}><span>{new Intl.DateTimeFormat("pt-BR", { weekday: "short" }).format(new Date(day + "T12:00:00"))}</span><strong>{day.slice(-2)}</strong><small>{weekCounts[index]} atend.</small><i><span style={{ transform: `scaleX(${weekCounts[index] / busiestDay})` }} /></i></button>)}</div>}
      {!loading && <article className="agenda-next-card">{nextAppointment ? <><div className="agenda-next-copy"><span className="auth-kicker">PRÓXIMO ATENDIMENTO</span><strong>{nextCustomer?.full_name ?? "Cliente"}</strong><p>{nextAppointment.service_name_snapshot} · {timeLabel(nextAppointment.starts_at, timezone)} · {nextAppointment.professional_name_snapshot}</p></div><button type="button" className="agenda-next-action" onClick={() => { setAnchorDay(dayKey(new Date(nextAppointment.starts_at), timezone)); setView("day"); }}>Ver na linha do tempo <ChevronRight size={15}/></button></> : <div className="agenda-next-copy"><span className="auth-kicker">PRÓXIMO ATENDIMENTO</span><strong>Agenda livre por enquanto</strong><p>Os próximos agendamentos aparecerão aqui.</p></div>}</article>}
      <div className="agenda-toolbar">
        <div className="agenda-date-nav"><button type="button" aria-label="Período anterior" onClick={() => moveRange(-1)}><ChevronLeft size={17}/></button><strong>{view === "week" ? dateLabel(days[0]) + " — " + dateLabel(days[6]) : dateLabel(anchorDay)}</strong><button type="button" aria-label="Próximo período" onClick={() => moveRange(1)}><ChevronRight size={17}/></button><input aria-label="Escolher data da agenda" type="date" value={anchorDay} onChange={(event) => setAnchorDay(event.target.value)}/></div>
        <div className="agenda-filters"><div className="agenda-segment"><button type="button" className={view === "day" ? "active" : ""} onClick={() => setView("day")}>Dia</button><button type="button" className={view === "week" ? "active" : ""} onClick={() => setView("week")}>Semana</button></div><select aria-label="Filtrar profissional" value={filterProfessional} onChange={(event) => setFilterProfessional(event.target.value)}><option value="all">Todas as profissionais</option>{professionals.map((professional) => <option key={professional.id} value={professional.id}>{professional.display_name}</option>)}</select></div>
      </div>
      {loading ? <div className="agenda-skeleton" aria-label="Carregando agenda"><div className="agenda-skeleton-card"/><div className="agenda-skeleton-card"/><div className="agenda-skeleton-card"/></div> : !professionals.length ? <div className="agenda-empty">Cadastre uma profissional para começar a organizar a agenda.</div> : (
        <div className={view === "week" ? "agenda-days week" : "agenda-days day"}>
          {days.map((day) => (
            <article className="agenda-day" key={day}>
              <header className="agenda-day-heading"><div><strong>{dateLabel(day)}</strong><span>{day}</span></div><div className="agenda-day-actions"><button type="button" onClick={() => openCreate(day)}><Plus size={13}/> Agendar</button><button type="button" className="muted" onClick={() => openBlock(day)}><Clock3 size={13}/> Bloquear</button></div></header>
              <div className="agenda-professionals">
                {visibleProfessionals.map((professional) => {
                  const events = eventsFor(day, professional.id);
                  return <section className="agenda-professional" key={professional.id}>
                    <h3>{professional.display_name}</h3>
                    {events.length ? <div className="agenda-event-list">{day === todayKey && <div className="agenda-now-line"><i/><span>AGORA</span></div>}{events.map((event) => {
                      if (event.type === "block" && event.block) return <article className="agenda-event block" key={event.id}>
                        <div className="agenda-event-time">{localInputTime(event.starts_at, timezone)} — {localInputTime(event.ends_at, timezone)}</div><strong>Bloqueio de agenda</strong><span>{event.block.block_reason}</span><button type="button" onClick={() => void releaseBlock(event.block!)} disabled={busy}>Liberar faixa</button>
                      </article>;
                      const item = event.appointment!;
                      const customer = customers.find((entry) => entry.id === item.customer_id);
                      return <article className={`agenda-event appointment status-${item.status}`} key={event.id}>
                        <div className="agenda-event-time">{localInputTime(item.starts_at, timezone)} — {localInputTime(item.ends_at, timezone)}</div><strong>{customer?.full_name ?? "Cliente"}</strong><span>{item.service_name_snapshot} · {item.duration_minutes_snapshot} min</span><small className="agenda-event-status">{item.status === "completed" ? <><Check size={11}/> Concluído</> : item.status === "checked_in" ? "Em atendimento" : item.status === "cancelled" ? "Cancelado" : "Confirmado"}</small>
                        {(item.status === "confirmed" || item.status === "checked_in") && <div className="agenda-event-actions"><button type="button" onClick={() => void completeAppointment(item)} disabled={busy}>Concluir</button>{item.status === "confirmed" && <><button type="button" onClick={() => openReschedule(item)}>Remarcar</button><button type="button" className="danger" onClick={() => { setCancelTarget(item); setCancelReason(""); setDialog("cancel"); }}>Cancelar</button></>}</div>}
                      </article>;
                    })}</div> : <div className="agenda-no-events">Sem compromissos</div>}
                  </section>;
                })}
              </div>
            </article>
          ))}
        </div>
      )}
      {dialog && <div className="agenda-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) { setDialog(null); setEditing(null); setCancelTarget(null); } }}>
        <section className="agenda-modal" role="dialog" aria-modal="true" aria-labelledby="agenda-dialog-title">
          <div className="agenda-modal-heading"><div><div className="auth-kicker">AGENDA • A4</div><h3 id="agenda-dialog-title">{dialog === "block" ? "Bloquear horário" : dialog === "cancel" ? "Cancelar agendamento" : editing ? "Remarcar agendamento" : "Novo agendamento"}</h3><p>{dialog === "block" ? "A faixa ficará indisponível para reservas públicas e administrativas." : dialog === "cancel" ? "O cancelamento libera a faixa sem apagar o histórico." : "A duração será calculada automaticamente pelo serviço escolhido."}</p></div><button type="button" aria-label="Fechar" onClick={() => { if (!busy) { setDialog(null); setEditing(null); setCancelTarget(null); } }}><X size={18}/></button></div>
          {dialog === "appointment" && <form onSubmit={saveAppointment}>
            {!editing && <label>Cliente<select value={customerId} onChange={(event) => setCustomerId(event.target.value)} required><option value="">Selecione uma cliente</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.full_name}</option>)}</select></label>}
            <label>Serviço<select value={serviceId} onChange={(event) => setServiceId(event.target.value)} required>{services.map((service) => <option key={service.id} value={service.id}>{service.name} · {service.duration_minutes} min</option>)}</select></label>
            <label>Profissional<select value={professionalId} onChange={(event) => setProfessionalId(event.target.value)} required>{professionals.map((professional) => <option key={professional.id} value={professional.id}>{professional.display_name}</option>)}</select></label>
            <div className="agenda-field-pair"><label>Data<input type="date" value={appointmentDay} min={dayKey(new Date(), timezone)} onChange={(event) => setAppointmentDay(event.target.value)} required/></label><label>Início<input type="time" value={appointmentTime} onChange={(event) => setAppointmentTime(event.target.value)} required/></label></div>
            {!editing && <label>Observações<textarea value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={1000} placeholder="Observações para a equipe (opcional)"/></label>}
            {serviceId && <p className="agenda-duration-note"><Clock3 size={15}/> Duração prevista: {services.find((service) => service.id === serviceId)?.duration_minutes ?? 0} minutos.</p>}
            {error && <div className="form-alert error">{error}</div>}<button className="agenda-button" type="submit" disabled={busy}>{busy ? "Salvando..." : editing ? "Salvar remarcação" : "Criar agendamento"}</button>
          </form>}
          {dialog === "block" && <form onSubmit={saveBlock}>
            <label>Profissional<select value={professionalId} onChange={(event) => setProfessionalId(event.target.value)} required>{professionals.map((professional) => <option key={professional.id} value={professional.id}>{professional.display_name}</option>)}</select></label>
            <label>Data<input type="date" value={blockDay} min={dayKey(new Date(), timezone)} onChange={(event) => setBlockDay(event.target.value)} required/></label>
            <div className="agenda-field-pair"><label>Início<input type="time" value={blockStart} onChange={(event) => setBlockStart(event.target.value)} required/></label><label>Fim<input type="time" value={blockEnd} onChange={(event) => setBlockEnd(event.target.value)} required/></label></div>
            <label>Motivo<textarea value={blockReason} onChange={(event) => setBlockReason(event.target.value)} minLength={3} maxLength={500} required placeholder="Ex.: Pausa, compromisso, manutenção"/></label>
            {error && <div className="form-alert error">{error}</div>}<button className="agenda-button" type="submit" disabled={busy}>{busy ? "Salvando..." : "Confirmar bloqueio"}</button>
          </form>}
          {dialog === "cancel" && <form onSubmit={cancelAppointment}>
            <p className="agenda-cancel-summary">{cancelTarget?.service_name_snapshot} · {cancelTarget ? timeLabel(cancelTarget.starts_at, timezone) : ""}</p>
            <label>Motivo do cancelamento<textarea value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} minLength={3} maxLength={500} required placeholder="Informe o motivo para manter o histórico."/></label>
            {error && <div className="form-alert error">{error}</div>}<button className="agenda-button danger-fill" type="submit" disabled={busy}>{busy ? "Cancelando..." : "Confirmar cancelamento"}</button>
          </form>}
        </section>
      </div>}
    </section>
  );
}
