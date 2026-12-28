import { useEffect, useState } from "react";
import { CheckCircle2, Gift, LoaderCircle, Sparkles, Ticket } from "lucide-react";
import { getSupabaseClient } from "./lib/supabase";
import "./public-loyalty-card.css";

type Card = {
  customerFirstName: string;
  businessName: string;
  businessLogoUrl: string | null;
  programName: string;
  rewardTitle: string;
  stampsRequired: number;
  stamps: number;
  progressPercent: number;
  rewards: { title: string; status: string; issuedAt: string; expiresAt: string | null }[];
  recentActivity: { type: string; at: string }[];
  expiresAt: string;
};

function date(value: string) {
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(new Date(value));
}

export default function PublicLoyaltyCard({ token }: { token: string }) {
  const [card, setCard] = useState<Card | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getSupabaseClient().functions.invoke("loyalty-card-access", { body: { action: "view", token } })
      .then(({ data, error: invokeError }) => {
        if (!active) return;
        if (invokeError || !data?.card) setError(data?.error ?? "Este cartão não está disponível. Solicite um novo link ao estabelecimento.");
        else setCard(data.card as Card);
      })
      .catch(() => { if (active) setError("Não foi possível carregar o cartão. Tente novamente mais tarde."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  if (loading) return <main className="public-loyalty-state"><LoaderCircle className="spin" size={25} /><span>Preparando seu cartão...</span></main>;
  if (error || !card) return <main className="public-loyalty-state"><div className="public-loyalty-error"><Gift size={25} /><h1>Cartão indisponível</h1><p>{error || "Solicite um novo link ao estabelecimento."}</p></div></main>;

  return <main className="public-loyalty-page">
    <header className="public-loyalty-header"><span className="public-loyalty-zorvia">ZORVIA</span><span>FIDELIDADE</span></header>
    <section className="public-loyalty-card">
      <div className="public-loyalty-card-brand">
        {card.businessLogoUrl ? <img src={card.businessLogoUrl} alt="" /> : <span className="public-loyalty-brand-mark"><Sparkles size={17} /></span>}
        <strong>{card.businessName}</strong>
        <span className="public-loyalty-pill">CARTÃO DIGITAL</span>
      </div>
      <div className="public-loyalty-intro"><small>SEU CARTÃO DE FIDELIDADE</small><h1>{card.customerFirstName}, sua próxima conquista está mais perto.</h1><p>{card.programName}</p></div>
      <div className="public-loyalty-stamps" aria-label={`${card.stamps} de ${card.stampsRequired} visitas`}>
        {Array.from({ length: card.stampsRequired }, (_, index) => <span className={index < card.stamps ? "earned" : ""} key={index}>{index < card.stamps ? <CheckCircle2 size={19} /> : <Ticket size={18} />}</span>)}
      </div>
      <div className="public-loyalty-progress"><div><span>SEU PROGRESSO</span><strong>{card.stamps}/{card.stampsRequired}</strong></div><div className="public-loyalty-track"><span style={{ width: card.progressPercent + "%" }} /></div></div>
      <div className="public-loyalty-prize"><Gift size={20} /><div><small>SEU PRÓXIMO BENEFÍCIO</small><strong>{card.rewardTitle}</strong></div><Sparkles size={17} /></div>
      {card.rewards.length > 0 && <div className="public-loyalty-history"><h2>Suas conquistas</h2>{card.rewards.map((reward, index) => <div key={index}><span>{reward.title}</span><small>{reward.status === "available" ? "Disponível" : reward.status === "redeemed" ? "Resgatado" : reward.status === "expired" ? "Expirado" : "Indisponível"}{reward.expiresAt ? " · até " + date(reward.expiresAt) : ""}</small></div>)}</div>}
      {card.recentActivity.length > 0 && <div className="public-loyalty-history"><h2>Atividade recente</h2>{card.recentActivity.map((event, index) => <div key={index}><span>{event.type}</span><small>{date(event.at)}</small></div>)}</div>}
      <p className="public-loyalty-footnote">Cada visita qualificada aproxima você de uma nova conquista. Consulte o estabelecimento para conhecer as condições.</p>
    </section>
    <footer className="public-loyalty-footer">Uma experiência de relacionamento impulsionada por <strong>ZORVIA</strong><small>Este link é pessoal. Se você não reconhece este cartão, entre em contato com o estabelecimento.</small></footer>
  </main>;
}
