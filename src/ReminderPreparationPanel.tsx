import { useCallback, useEffect, useState } from "react";
import { BellRing, Clock3, RefreshCw, ShieldCheck } from "lucide-react";
import { getSupabaseClient } from "./lib/supabase";

type Reminder = {
  id: string;
  appointment_id: string;
  reminder_kind: "appointment_24h" | "appointment_2h";
  scheduled_for: string;
  send_window_starts_at: string;
  send_window_ends_at: string;
  status: "scheduled" | "cancelled";
  cancellation_reason: string | null;
};
type Template = { id: string; template_key: "appointment_24h" | "appointment_2h"; name: string; body: string; business_id: string | null; is_active: boolean };

function dateTime(value: string) {
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

export default function ReminderPreparationPanel({ businessId }: { businessId: string }) {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [restricted, setRestricted] = useState(false);

  const load = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true);
    else setLoading(true);
    setError("");
    const supabase = getSupabaseClient();
    const [queueResult, templateResult] = await Promise.all([
      supabase.from("appointment_reminder_queue")
        .select("id,appointment_id,reminder_kind,scheduled_for,send_window_starts_at,send_window_ends_at,status,cancellation_reason")
        .eq("business_id", businessId)
        .order("scheduled_for", { ascending: true })
        .limit(12),
      supabase.from("whatsapp_reminder_templates")
        .select("id,template_key,name,body,business_id,is_active")
        .or(`business_id.is.null,business_id.eq.${businessId}`)
        .order("template_key"),
    ]);
    const queueAccessDenied = Boolean(queueResult.error && /permission denied|row-level security/i.test(queueResult.error.message));
    setRestricted(queueAccessDenied);
    if (queueResult.error && !queueAccessDenied) setError(queueResult.error.message);
    if (templateResult.error && !/permission denied|row-level security/i.test(templateResult.error.message)) setError(templateResult.error.message);
    setReminders(queueResult.data ?? []);
    setTemplates(templateResult.data ?? []);
    setLoading(false);
    setRefreshing(false);
  }, [businessId]);

  useEffect(() => { void load(); }, [load]);

  const scheduled = reminders.filter((item) => item.status === "scheduled").length;
  const cancelled = reminders.filter((item) => item.status === "cancelled").length;

  return (
    <section className="reminder-prep-panel" aria-labelledby="reminder-prep-title">
      <div className="reminder-prep-heading">
        <div>
          <div className="auth-kicker">RELACIONAMENTO • FASE A8</div>
          <h2 id="reminder-prep-title"><BellRing size={18}/> Preparação de lembretes <span>ENVIO DESATIVADO</span></h2>
          <p>Programações futuras só são criadas com autorização específica da cliente. Nenhuma mensagem sai da ZORVIA nesta fase.</p>
        </div>
        <button type="button" className="reminder-prep-refresh" onClick={() => void load(true)} disabled={refreshing} aria-label="Atualizar lembretes">
          <RefreshCw size={15} className={refreshing ? "spin" : ""}/> Atualizar
        </button>
      </div>
      <div className="reminder-prep-stats">
        <div><strong>{loading || restricted ? "—" : scheduled}</strong><span>Programados</span></div>
        <div><strong>{loading || restricted ? "—" : cancelled}</strong><span>Cancelados</span></div>
        <div><strong>{templates.length || "—"}</strong><span>Modelos disponíveis</span></div>
      </div>
      {error && <div className="form-alert error" role="alert">{error}</div>}
      <div className="reminder-prep-subhead"><h3><Clock3 size={15}/> Fila de preparação</h3><small>Janela local: 09h às 18h</small></div>
      {loading ? <div className="reminder-prep-empty">Carregando fila...</div> : restricted ? <div className="reminder-prep-empty">A fila é restrita às funções owner, admin e manager deste estabelecimento.</div> : reminders.length ? (
        <div className="reminder-prep-list">
          {reminders.map((item) => (
            <article className="reminder-prep-row" key={item.id}>
              <div className="reminder-prep-dot" />
              <div className="reminder-prep-copy">
                <strong>{item.reminder_kind === "appointment_24h" ? "Lembrete — 24 horas" : "Lembrete — 2 horas"}</strong>
                <span>Agendamento {item.appointment_id.slice(0, 8).toUpperCase()} · {dateTime(item.scheduled_for)}</span>
                <small>Janela {dateTime(item.send_window_starts_at)}–{dateTime(item.send_window_ends_at)}</small>
                {item.cancellation_reason && <small>Motivo: {item.cancellation_reason.replaceAll("_", " ")}</small>}
              </div>
              <span className={item.status === "scheduled" ? "reminder-status scheduled" : "reminder-status cancelled"}>{item.status === "scheduled" ? "Programado" : "Cancelado"}</span>
            </article>
          ))}
        </div>
      ) : <div className="reminder-prep-empty">Nenhum lembrete preparado. Somente agendamentos com consentimento específico entram nesta fila.</div>}
      <div className="reminder-prep-subhead templates"><h3><ShieldCheck size={15}/> Modelos de mensagem</h3><small>Prévia • sem envio</small></div>
      <div className="reminder-template-grid">
        {templates.map((template) => (
          <article className="reminder-template" key={template.id}>
            <div><strong>{template.name}</strong><span>{template.business_id ? "Personalizado pelo estabelecimento" : "Modelo padrão ZORVIA"}</span></div>
            <p>{template.body}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
