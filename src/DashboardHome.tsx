import { useEffect, useMemo, useState } from "react";
import { Activity, ArrowRight, Bell, CalendarDays, CheckCircle2, Clock3, Gift, Globe2, QrCode, Sparkles, Users, Wallet } from "lucide-react";
import { getSupabaseClient } from "./lib/supabase";
import "./dashboard-home.css";

type Appointment = { id: string; customer_id: string; starts_at: string; ends_at: string; status: string; service_name_snapshot: string; professional_name_snapshot: string };
type Visit = { occurred_at: string; paid_at: string | null; amount: number | string | null; payment_status: string; reversed_at: string | null };
type QueueItem = { id: string; customer_id: string; status: string; position: number; checked_in_at: string };
type Notice = { id: string; title: string; body: string; created_at: string };
type DayPulse = { key: string; label: string; appointments: number; revenue: number };

function dayKey(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const get = (key: string) => parts.find((part) => part.type === key)?.value ?? "";
  return get("year") + "-" + get("month") + "-" + get("day");
}
function startOfDay(day: string, timezone: string) {
  const [year, month, date] = day.split("-").map(Number);
  const guess = Date.UTC(year, month - 1, date);
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date(guess));
  const get = (key: string) => Number(parts.find((part) => part.type === key)?.value ?? 0);
  const represented = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return new Date(guess - (represented - guess)).toISOString();
}
function shiftDay(day: string, amount: number) {
  const date = new Date(day + "T12:00:00Z"); date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}
function money(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(value);
}
function time(value: string, timezone: string) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: timezone, hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}
function formatDay(date: Date, timezone: string) {
  return new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: timezone }).format(date);
}
function firstName(value: string) {
  return value.trim().split(/\s+/)[0] || "Olá";
}

export default function DashboardHome({ businessId, businessName, userName, onOpenAgenda, onOpenQueue, onOpenNotifications, onOpenShowcase, onOpenDigital }: {
  businessId: string; businessName: string; userName: string;
  onOpenAgenda: () => void; onOpenQueue: () => void; onOpenNotifications: () => void; onOpenShowcase: () => void; onOpenDigital: () => void;
}) {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [weekAppointments, setWeekAppointments] = useState<Appointment[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [notifications, setNotifications] = useState<Notice[]>([]);
  const [stampsThisWeek, setStampsThisWeek] = useState(0);
  const [customerNames, setCustomerNames] = useState<Record<string, string>>({});
  const [timezone, setTimezone] = useState("America/Sao_Paulo");
  const [activeProfessionals, setActiveProfessionals] = useState(0);
  const [hours, setHours] = useState<{opens_at:string|null;closes_at:string|null;is_closed:boolean}|null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const today = dayKey(new Date(), timezone);
  const tomorrow = shiftDay(today, 1);
  const weekStart = shiftDay(today, -((new Date(today + "T12:00:00Z").getUTCDay() + 6) % 7));
  const weekEnd = shiftDay(weekStart, 7);
  const dayStart = startOfDay(today, timezone);
  const dayEnd = startOfDay(tomorrow, timezone);
  const weekStartIso = startOfDay(weekStart, timezone);
  const weekEndIso = startOfDay(weekEnd, timezone);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true); setLoadError("");
      const db = getSupabaseClient();
      const businessResult = await db.from("businesses").select("timezone").eq("id", businessId).single();
      const tz = businessResult.data?.timezone || "America/Sao_Paulo";
      const localToday = dayKey(new Date(), tz);
      const localTomorrow = shiftDay(localToday, 1);
      const localWeekStart = shiftDay(localToday, -((new Date(localToday + "T12:00:00Z").getUTCDay() + 6) % 7));
      const localWeekEnd = shiftDay(localWeekStart, 7);
      const start = startOfDay(localToday, tz);
      const end = startOfDay(localTomorrow, tz);
      const weekStartAt = startOfDay(localWeekStart, tz);
      const weekEndAt = startOfDay(localWeekEnd, tz);
      const weekday = new Date(localToday + "T12:00:00Z").getUTCDay();
      const [todayAppointments, weekAppointments, weekVisits, queueResult, notificationResult, professionalResult, hoursResult, customerResult, stampsResult] = await Promise.all([
        db.from("appointments").select("id,customer_id,starts_at,ends_at,status,service_name_snapshot,professional_name_snapshot").eq("business_id", businessId).gte("starts_at", start).lt("starts_at", end).neq("status", "cancelled").order("starts_at"),
        db.from("appointments").select("id,customer_id,starts_at,ends_at,status,service_name_snapshot,professional_name_snapshot").eq("business_id", businessId).gte("starts_at", weekStartAt).lt("starts_at", weekEndAt).neq("status", "cancelled").order("starts_at"),
        db.from("customer_visits").select("occurred_at,paid_at,amount,payment_status,reversed_at").eq("business_id", businessId).eq("payment_status", "paid").is("reversed_at", null).gte("paid_at", weekStartAt).lt("paid_at", weekEndAt),
        db.from("walk_in_queue").select("id,customer_id,status,position,checked_in_at").eq("business_id", businessId).eq("queue_date", localToday).eq("status", "waiting_validation").order("position"),
        db.from("internal_notifications").select("id,title,body,created_at").eq("business_id", businessId).is("read_at", null).order("created_at", { ascending: false }).limit(4),
        db.from("professionals").select("id", { count: "exact", head: true }).eq("business_id", businessId).eq("is_active", true),
        db.from("business_hours").select("opens_at,closes_at,is_closed").eq("business_id", businessId).eq("day_of_week", weekday).maybeSingle(),
        db.from("customers").select("id,full_name").eq("business_id", businessId),
        db.from("loyalty_ledger").select("id", { count: "exact", head: true }).eq("business_id", businessId).eq("event_type", "stamp").gte("created_at", weekStartAt).lt("created_at", weekEndAt),
      ]);
      const results = [todayAppointments, weekAppointments, weekVisits, queueResult, notificationResult, professionalResult, hoursResult, customerResult, stampsResult];
      const failed = results.find((result) => result.error);
      if (!active) return;
      if (failed?.error) { setLoadError("Alguns indicadores não puderam ser carregados. Atualize o painel para tentar novamente."); setLoading(false); return; }
      setTimezone(tz);
      setAppointments(todayAppointments.data ?? []);
      setWeekAppointments(weekAppointments.data ?? []);
      setVisits(weekVisits.data ?? []);
      setQueue(queueResult.data ?? []);
      setNotifications(notificationResult.data ?? []);
      setStampsThisWeek(stampsResult.count ?? 0);
      setActiveProfessionals(professionalResult.count ?? 0);
      setHours(hoursResult.data ?? null);
      setCustomerNames(Object.fromEntries((customerResult.data ?? []).map((customer) => [customer.id, customer.full_name])));
      setLoading(false);
    }
    void load().catch(() => { if (active) { setLoadError("Não foi possível carregar os indicadores do estabelecimento."); setLoading(false); } });
    return () => { active = false; };
  }, [businessId]);

  const todayVisits = visits.filter((visit) => visit.paid_at && visit.paid_at >= dayStart && visit.paid_at < dayEnd);
  const todayRevenue = todayVisits.reduce((sum, visit) => sum + Number(visit.amount ?? 0), 0);
  const nextAppointment = appointments.filter((item) => new Date(item.ends_at).getTime() >= Date.now()).sort((a,b) => new Date(a.starts_at).getTime()-new Date(b.starts_at).getTime())[0] ?? null;
  const todayCount = appointments.length;
  const capacityMinutes = hours && !hours.is_closed && hours.opens_at && hours.closes_at && activeProfessionals
    ? Math.max(0, (Number(hours.closes_at.slice(0,2))*60+Number(hours.closes_at.slice(3,5)))-(Number(hours.opens_at.slice(0,2))*60+Number(hours.opens_at.slice(3,5)))) * activeProfessionals : 0;
  const bookedMinutes = appointments.reduce((sum, item) => sum + Math.max(0, (new Date(item.ends_at).getTime()-new Date(item.starts_at).getTime())/60000), 0);
  const occupancy = capacityMinutes > 0 ? Math.min(100, Math.round(bookedMinutes/capacityMinutes*100)) : null;
  const pulse = useMemo<DayPulse[]>(() => Array.from({length:7},(_,index)=>{
    const key=shiftDay(weekStart,index);
    const items=weekAppointments.filter(item=>dayKey(new Date(item.starts_at),timezone)===key);
    const paid=visits.filter(visit=>visit.paid_at && visit.paid_at>=weekStartIso && visit.paid_at<weekEndIso && dayKey(new Date(visit.paid_at),timezone)===key);
    return {key,label:new Intl.DateTimeFormat("pt-BR",{weekday:"short",timeZone:timezone}).format(new Date(key+"T12:00:00Z")).replace(".",""),appointments:items.length,revenue:paid.reduce((sum,visit)=>sum+Number(visit.amount??0),0)};
  }),[weekAppointments,visits,weekStart,timezone,weekStartIso,weekEndIso]);
  const maxRevenue = Math.max(1,...pulse.map(item=>item.revenue));
  const maxAppointments = Math.max(1,...pulse.map(item=>item.appointments));
  const greeting = new Date().getHours() < 12 ? "Bom dia" : new Date().getHours() < 18 ? "Boa tarde" : "Boa noite";

  return <div className="dashboard-command">
    <section className="day-hero">
      <div className="day-hero-top"><div><span className="day-eyebrow"><Sparkles size={13}/> {formatDay(new Date(),timezone)}</span><h1>{greeting}, {firstName(userName)}.</h1><p>Veja o que está acontecendo em <strong>{businessName}</strong> hoje.</p></div><div className="day-live-mark"><span className="live-pulse"/><span>Operação de hoje</span></div></div>
      <div className="day-metrics">
        <article className="day-revenue"><span><Wallet size={16}/> Receita recebida</span><strong>{loading || loadError ? "—" : money(todayRevenue)}</strong><small>{loading ? "Atualizando…" : loadError ? "Dados indisponíveis" : todayVisits.length+" pagamentos confirmados hoje"}</small></article>
        <article><span><CalendarDays size={16}/> Atendimentos</span><strong>{loading || loadError ? "—" : todayCount}</strong><small>Agendamentos de hoje</small></article>
        <article><span><Activity size={16}/> Ocupação</span><strong>{loading || loadError ? "—" : occupancy === null ? "—" : occupancy+"%"}</strong><small>{occupancy === null ? "Configure os horários" : "Da capacidade configurada"}</small></article>
      </div>
      {loadError && <p className="day-load-error" role="status">{loadError}</p>}
    </section>

    <section className="dashboard-now">
      <div className="section-title-row"><div><span className="section-kicker">Na agenda</span><h2>Agora e a seguir</h2></div><button type="button" className="text-link" onClick={onOpenAgenda}>Abrir agenda <ArrowRight size={15}/></button></div>
      <article className="next-appointment-card">
        <div className="next-time-rail"><Clock3 size={18}/><strong>{nextAppointment ? time(nextAppointment.starts_at,timezone) : "—"}</strong><small>{nextAppointment ? time(nextAppointment.ends_at,timezone) : "Sem horário"}</small></div>
        <div className="next-appointment-copy">{nextAppointment ? <><span className={"appointment-state "+nextAppointment.status}>{nextAppointment.status==="checked_in"?"Em atendimento":nextAppointment.status==="completed"?"Concluído":"Próximo atendimento"}</span><h3>{customerNames[nextAppointment.customer_id] || "Cliente"}</h3><p>{nextAppointment.service_name_snapshot} · {nextAppointment.professional_name_snapshot}</p></> : <><span className="appointment-state">Agenda tranquila</span><h3>Nenhum próximo atendimento</h3><p>Quando houver um agendamento futuro, ele aparecerá aqui.</p></>}</div>
        <button type="button" className="next-appointment-action" onClick={onOpenAgenda}>{nextAppointment?.status==="checked_in" ? "Acompanhar atendimento" : "Ver na agenda"} <ArrowRight size={16}/></button>
      </article>
      <div className="queue-quick-row"><div><span className="queue-icon"><Users size={16}/></span><div><strong>{queue.length ? queue.length+" check-in(s) aguardando validação" : "Nenhum check-in pendente"}</strong><small>Fila de chegada pelo QR do estabelecimento</small></div></div><button type="button" onClick={onOpenQueue}>Abrir fila <ArrowRight size={15}/></button></div>
    </section>

    <section className="dashboard-attention">
      <div className="section-title-row"><div><span className="section-kicker">Central de ação</span><h2>Precisa de você</h2></div><button type="button" className="text-link" onClick={onOpenNotifications}>Todas as notificações <ArrowRight size={15}/></button></div>
      <div className="attention-grid">
        <button type="button" className="attention-card queue" onClick={onOpenQueue}><span className="attention-icon"><Users size={18}/></span><strong>{loading || loadError?"—":queue.length}</strong><span>Check-ins para validar</span><small>{queue.length ? "Revise e atribua uma profissional" : "Fila em dia"}</small></button>
        <button type="button" className="attention-card notifications" onClick={onOpenNotifications}><span className="attention-icon"><Bell size={18}/></span><strong>{loading || loadError?"—":notifications.length}</strong><span>Notificações não lidas</span><small>{notifications.length ? notifications[0].title : "Sem alertas pendentes"}</small></button>
      </div>
    </section>

    <section className="dashboard-pulse">
      <div className="section-title-row"><div><span className="section-kicker">Ritmo recente</span><h2>Pulso da semana</h2></div><span className="pulse-period">Segunda a domingo</span></div>
      <div className="pulse-panels">
        <div className="pulse-chart"><div className="pulse-heading"><strong>Atendimentos</strong><small>Agendamentos por dia</small></div><div className="pulse-bars" role="img" aria-label="Atendimentos agendados por dia da semana">{pulse.map((item)=> <div className="pulse-bar-col" key={item.key}><span>{item.appointments}</span><i><b style={{height:Math.max(4,item.appointments/maxAppointments*100)+"%"}}/></i><small>{item.label}</small></div>)}</div></div>
        <div className="pulse-chart revenue-chart"><div className="pulse-heading"><strong>Receita</strong><small>Pagamentos confirmados</small></div><div className="pulse-bars" role="img" aria-label="Receita recebida por dia da semana">{pulse.map((item)=> <div className="pulse-bar-col" key={item.key}><span>{item.revenue?money(item.revenue):"—"}</span><i><b style={{height:Math.max(4,item.revenue/maxRevenue*100)+"%"}}/></i><small>{item.label}</small></div>)}</div></div>
      </div>
      <div className="pulse-stamps"><span className="stamps-icon"><Gift size={16}/></span><div><strong>{loading || loadError ? "—" : stampsThisWeek}</strong><small>Carimbos registrados nesta semana</small></div><span className="stamps-caption">Fidelidade</span></div>
      <p className="pulse-note"><CheckCircle2 size={14}/> Apenas dados registrados neste estabelecimento entram no resumo.</p>
    </section>

    <section className="dashboard-shortcuts">
      <div className="section-title-row"><div><span className="section-kicker">Crescimento</span><h2>Atalhos vivos</h2></div></div>
      <div className="shortcut-grid">
        <button type="button" className="shortcut-card" onClick={onOpenShowcase}><span className="shortcut-icon"><Globe2 size={19}/></span><span><strong>Vitrine</strong><small>Perfil público e apresentação</small></span><ArrowRight size={16}/></button>
        <button type="button" className="shortcut-card" onClick={onOpenDigital}><span className="shortcut-icon"><Gift size={19}/></span><span><strong>Laço Digital</strong><small>Relacionamento e presentes</small></span><ArrowRight size={16}/></button>
        <button type="button" className="shortcut-card" onClick={onOpenDigital}><span className="shortcut-icon"><QrCode size={19}/></span><span><strong>QR do estabelecimento</strong><small>Entrada e compartilhamento</small></span><ArrowRight size={16}/></button>
      </div>
    </section>
  </div>;
}
