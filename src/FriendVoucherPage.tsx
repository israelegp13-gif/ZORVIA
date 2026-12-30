import { useEffect, useState } from "react";
import { Gift, LoaderCircle, Sparkles } from "lucide-react";
import { callPublicEntryAccess } from "./lib/public-entry-api";
import PublicBookingFlow from "./PublicBookingFlow";
import "./public-entry.css";

type Context = {
  business: { name: string; logoUrl: string | null; timezone: string };
  campaign: { name: string; endsOn: string };
  gift: string;
  expiresAt: string;
  loyaltyProgram: { active: boolean; name: string; description: string | null } | null;
  services: { id: string; name: string; description: string | null; durationMinutes: number; price: number }[];
  professionals: { id: string; name: string }[];
};

export default function FriendVoucherPage({ token }: { token: string }) {
  const [context, setContext] = useState<Context | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    callPublicEntryAccess<Context>({ action: "friend-context", token })
      .then((data) => { if (active) setContext(data); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Este vale não está disponível."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  if (loading) return <main className="entry-state"><LoaderCircle className="spin" size={26}/><span>Preparando seu convite...</span></main>;
  if (error || !context) return <main className="entry-state"><div className="entry-error"><Gift size={30}/><h1>Vale indisponível</h1><p>{error || "Este vale expirou ou já foi utilizado."}</p><a href="/">Conheça a ZORVIA</a></div></main>;

  return <main className="entry-page">
    <header className="entry-top"><a href="/" className="entry-brand">ZORVIA<span>.</span></a><span>LAÇO DIGITAL • VALE DA AMIGA</span></header>
    <section className="envelope-hero">
      <div className="envelope-hero-mark">{context.business.logoUrl ? <img src={context.business.logoUrl} alt=""/> : <Gift size={26}/>}</div>
      <span>UM CONVITE DE {context.business.name.toLocaleUpperCase("pt-BR")}</span>
      <h1>Uma amiga lembrou de você.</h1>
      <p>Você recebeu um mimo especial. Escolha um serviço participante e agende sua primeira visita em um horário disponível na agenda.</p>
    </section>
    <section className="envelope-gifts" aria-label="Detalhes do vale">
      <article className="envelope-gift">
        <small><Sparkles size={12}/> SEU MIMO</small>
        <strong>{context.gift}</strong>
        <p>O mimo fica reservado após a confirmação do agendamento e será entregue após a conclusão e o pagamento do serviço.</p>
      </article>
      <article className="envelope-gift">
        <small><Gift size={12}/> VALIDADE</small>
        <strong>Até {new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: context.business.timezone }).format(new Date(context.expiresAt))}</strong>
        <p>Válido por até 30 dias, sempre limitado ao encerramento da campanha. Uso único.</p>
      </article>
    </section>
    <PublicBookingFlow token={token} services={context.services} professionals={context.professionals}
      timezone={context.business.timezone} loyaltyProgram={context.loyaltyProgram} friendMode customerGift={context.gift}/>
    <footer className="entry-footer"><span>Uma experiência de relacionamento impulsionada por <strong>ZORVIA</strong></span><small>A participação no programa de fidelidade é opcional e depende de consentimento separado.</small></footer>
  </main>;
}
