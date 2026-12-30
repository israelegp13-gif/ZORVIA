import { useEffect, useState } from "react";
import {
  CalendarCheck,
  CheckCircle2,
  Clock3,
  Gift,
  Mail,
  MailOpen,
  Repeat2,
  Ticket,
  UserRoundPlus,
} from "lucide-react";
import { getSupabaseClient } from "./lib/supabase";
import "./digital-envelope-results.css";

type Campaign = { id: string; name: string };
type Summary = {
  envelopes_total: number;
  envelopes_opened: number;
  returns: number;
  vouchers_issued: number;
  vouchers_used: number;
  vouchers_expired: number;
  new_friends_converted: number;
  gifts_reserved: number;
  gifts_delivered: number;
  completed_visits: number;
  paid_visits: number;
  pending_payment_visits: number;
  paid_revenue: number | string;
};

function dateValue(offset = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function currency(value: number | string) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value) || 0);
}

const emptySummary: Summary = {
  envelopes_total: 0,
  envelopes_opened: 0,
  returns: 0,
  vouchers_issued: 0,
  vouchers_used: 0,
  vouchers_expired: 0,
  new_friends_converted: 0,
  gifts_reserved: 0,
  gifts_delivered: 0,
  completed_visits: 0,
  paid_visits: 0,
  pending_payment_visits: 0,
  paid_revenue: 0,
};

export default function DigitalEnvelopeResultsPanel({
  businessId,
  campaigns,
}: {
  businessId: string;
  campaigns: Campaign[];
}) {
  const [campaignId, setCampaignId] = useState("");
  const [from, setFrom] = useState(() => dateValue(-29));
  const [to, setTo] = useState(() => dateValue());
  const [summary, setSummary] = useState<Summary>(emptySummary);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadResults() {
      setLoading(true);
      setError("");
      try {
        const { data, error: rpcError } = await getSupabaseClient().rpc("get_digital_envelope_campaign_results", {
          p_business_id: businessId,
          p_campaign_id: campaignId || null,
          p_from: from || null,
          p_to: to || null,
        });
        if (rpcError) throw rpcError;
        if (active) setSummary(data?.summary ?? emptySummary);
      } catch (reason) {
        if (active) {
          setSummary(emptySummary);
          setError(reason instanceof Error ? reason.message : "Não foi possível carregar os resultados.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadResults();
    return () => { active = false; };
  }, [businessId, campaignId, from, to]);

  const cards = [
    { label: "Envelopes emitidos", value: String(summary.envelopes_total), detail: "links individuais gerados", icon: Mail },
    { label: "Envelopes abertos", value: String(summary.envelopes_opened), detail: "aberturas registradas no período", icon: MailOpen },
    { label: "Retornos concluídos", value: String(summary.returns), detail: "mimo da cliente utilizado", icon: Repeat2 },
    { label: "Vales emitidos", value: String(summary.vouchers_issued), detail: "convites individuais liberados", icon: Ticket },
    { label: "Vales usados", value: String(summary.vouchers_used), detail: "primeira visita agendada", icon: CheckCircle2 },
    { label: "Vales expirados", value: String(summary.vouchers_expired), detail: "fora do prazo de uso", icon: Clock3 },
    { label: "Amigas novas convertidas", value: String(summary.new_friends_converted), detail: "novas clientes no CRM", icon: UserRoundPlus },
    { label: "Mimos reservados", value: String(summary.gifts_reserved), detail: "vinculados a agendamentos", icon: Gift },
    { label: "Mimos entregues", value: String(summary.gifts_delivered), detail: "visita concluída e não estornada", icon: CalendarCheck },
  ];

  return (
    <section className="digital-results" aria-labelledby="digital-results-title">
      <div className="digital-results-heading">
        <div>
          <span>INTELIGÊNCIA DE RELACIONAMENTO</span>
          <h3 id="digital-results-title">Resultados do Laço Digital</h3>
          <p>Veja o que virou visita, retorno e receita recebida — sem transformar agendamento em faturamento.</p>
        </div>
        <div className="digital-results-total">
          <small>RECEITA RECEBIDA</small>
          <strong>{currency(summary.paid_revenue)}</strong>
          <span>{summary.paid_visits} visitas pagas</span>
        </div>
      </div>

      <div className="digital-results-filters">
        <label>
          Campanha
          <select value={campaignId} onChange={(event) => setCampaignId(event.target.value)}>
            <option value="">Todas as campanhas</option>
            {campaigns.map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.name}</option>)}
          </select>
        </label>
        <label>
          De
          <input type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} />
        </label>
        <label>
          Até
          <input type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} />
        </label>
      </div>

      {loading ? <div className="digital-results-state">Atualizando indicadores...</div> :
        error ? <div className="digital-results-error" role="alert">{error}</div> :
        <>
          <div className="digital-results-grid">
            {cards.map(({ label, value, detail, icon: Icon }) => (
              <article className="digital-results-card" key={label}>
                <span className="digital-results-icon"><Icon size={16} /></span>
                <small>{label}</small>
                <strong>{value}</strong>
                <span>{detail}</span>
              </article>
            ))}
          </div>
          <div className="digital-results-footer">
            <div><span>Atendimentos concluídos</span><strong>{summary.completed_visits}</strong></div>
            <div><span>Pagamentos pendentes</span><strong>{summary.pending_payment_visits}</strong></div>
            <div><span>Receita confirmada</span><strong>{currency(summary.paid_revenue)}</strong></div>
          </div>
        </>
      }
      <p className="digital-results-note">
        A receita considera somente visitas registradas, pagas e não estornadas. Agendamentos sem atendimento concluído não entram no faturamento. Registros antigos ficam como pagamento pendente até confirmação.
      </p>
    </section>
  );
}
