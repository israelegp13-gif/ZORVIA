import { useEffect, useState } from "react";
import { Gift, LoaderCircle, Sparkles } from "lucide-react";
import { callPublicEntryAccess } from "./lib/public-entry-api";
import PublicBookingFlow from "./PublicBookingFlow";
import "./public-entry.css";

type EnvelopeContext = {
  business: { name: string; logoUrl: string | null; timezone: string };
  campaign: { name: string; startsOn: string; endsOn: string };
  envelope: { number: number; status: "opened" };
  gifts: { customerGift: string; friendGift: string };
  services: { id: string; name: string; description: string | null; durationMinutes: number; price: number }[];
  professionals: { id: string; name: string }[];
};

export default function DigitalEnvelopePage({ token }: { token: string }) {
  const [context, setContext] = useState<EnvelopeContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    callPublicEntryAccess<EnvelopeContext>({ action: "envelope-context", token })
      .then((data) => { if (active) setContext(data); })
      .catch(() => { if (active) setError("Este envelope já foi utilizado, expirou ou não está mais disponível."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  if (loading) return <main className="entry-state"><LoaderCircle className="spin" size={26}/><span>Preparando seu presente...</span></main>;
  if (error || !context) return <main className="entry-state"><div className="entry-error"><Gift size={30}/><h1>Envelope indisponível</h1><p>{error}</p><a href="/">Conheça a ZORVIA</a></div></main>;

  return <main className="entry-page">
    <header className="entry-top"><a href="/" className="entry-brand">ZORVIA<span>.</span></a><span>LAÇO DIGITAL</span></header>
    <section className="envelope-hero">
      <div className="envelope-hero-mark">{context.business.logoUrl ? <img src={context.business.logoUrl} alt="" /> : <Gift size={26}/>}</div>
      <span>UM PRESENTE DE {context.business.name.toLocaleUpperCase("pt-BR")}</span>
      <h1>Seu carinho merece um momento especial.</h1>
      <p>Seu envelope foi aberto. Escolha um serviço participante e um horário livre na agenda para reservar seu mimo.</p>
    </section>
    <section className="envelope-gifts" aria-label="Presentes da campanha">
      <article className="envelope-gift">
        <small><Sparkles size={12}/> SEU MIMO</small>
        <strong>{context.gifts.customerGift}</strong>
        <p>Fica reservado no agendamento e será entregue após a conclusão e o pagamento do serviço.</p>
      </article>
      <article className="envelope-gift">
        <small><Gift size={12}/> MIMO PARA UMA AMIGA</small>
        <strong>{context.gifts.friendGift}</strong>
        <p>O convite individual para sua amiga será liberado na próxima etapa da experiência.</p>
      </article>
    </section>
    <PublicBookingFlow
      token={token}
      services={context.services}
      professionals={context.professionals}
      timezone={context.business.timezone}
      loyaltyProgram={null}
      envelopeMode
      customerGift={context.gifts.customerGift}
    />
    <footer className="entry-footer"><span>Uma experiência de relacionamento impulsionada por <strong>ZORVIA</strong></span><small>O mimo não substitui nem reduz o valor do serviço contratado.</small></footer>
  </main>;
}
