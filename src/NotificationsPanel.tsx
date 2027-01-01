import { useCallback, useEffect, useState } from "react";
import { Bell, Check, RefreshCw } from "lucide-react";
import { getSupabaseClient } from "./lib/supabase";

type NotificationRecord = {
  id: string;
  event_type: "new_appointment" | "appointment_cancelled" | "appointment_rescheduled" | "appointment_check_in" | "queue_check_in" | "billing_past_due" | "billing_recovered";
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
  }).format(new Date(value));
}

export default function NotificationsPanel({ businessId }: { businessId: string }) {
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      const { data, error: queryError } = await getSupabaseClient()
        .from("internal_notifications")
        .select("id,event_type,title,body,read_at,created_at")
        .eq("business_id", businessId)
        .order("created_at", { ascending: false })
        .limit(12);
      if (queryError) throw queryError;
      setItems(data ?? []);
    } catch (queryError) {
      setError(queryError instanceof Error ? queryError.message : "Não foi possível carregar as notificações.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [businessId]);

  useEffect(() => {
    void load();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(true);
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [load]);

  async function markRead(id: string) {
    setError("");
    const { data, error: actionError } = await getSupabaseClient().rpc("mark_internal_notification_read", {
      p_business_id: businessId,
      p_notification_id: id,
    });
    if (actionError) {
      setError(actionError.message);
      return;
    }
    if (data) {
      setItems((current) => current.map((item) => item.id === id ? { ...item, read_at: new Date().toISOString() } : item));
    }
  }

  const unread = items.filter((item) => !item.read_at).length;

  return (
    <section className="notifications-panel" aria-labelledby="notifications-title">
      <div className="notifications-heading">
        <div>
          <div className="auth-kicker">ACOMPANHAMENTO DA OPERAÇÃO</div>
          <h2 id="notifications-title"><Bell size={18} /> Notificações internas <span>{unread}</span></h2>
          <p>Atualizações de agendamentos, chegadas e situação da assinatura, visíveis apenas à equipe autorizada.</p>
        </div>
        <button type="button" className="notifications-refresh" onClick={() => void load(true)} disabled={refreshing} aria-label="Atualizar notificações">
          <RefreshCw size={15} className={refreshing ? "spin" : ""} /> Atualizar
        </button>
      </div>
      {error && <div className="form-alert error" role="alert">{error}</div>}
      {loading ? <div className="notifications-empty">Carregando notificações...</div> : items.length === 0 ? (
        <div className="notifications-empty">Tudo em dia. Novas movimentações aparecerão aqui.</div>
      ) : (
        <div className="notifications-list">
          {items.map((item) => (
            <article className={item.read_at ? "notification-row is-read" : "notification-row"} key={item.id}>
              <span className="notification-dot" aria-hidden="true" />
              <div className="notification-copy">
                <div className="notification-meta"><strong>{item.title}</strong><time dateTime={item.created_at}>{formatDate(item.created_at)}</time></div>
                <p>{item.body}</p>
              </div>
              {!item.read_at && <button type="button" className="notification-read" onClick={() => void markRead(item.id)} aria-label={`Marcar ${item.title} como lida`}><Check size={15} /><span>Marcar como lida</span></button>}
              {item.read_at && <span className="notification-read-state">Lida</span>}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
