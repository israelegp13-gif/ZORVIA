import { useEffect, useState } from "react";
import { Gift, LoaderCircle, Share2, Sparkles } from "lucide-react";
import { callPublicEntryAccess } from "./lib/public-entry-api";
import PublicBookingFlow from "./PublicBookingFlow";
import "./public-entry.css";

type EnvelopeContext = {
  business: { name: string; logoUrl: string | null; timezone: string };
  campaign: { name: string; startsOn: string; endsOn: string };
  envelope: { number: number; status: "opened" };
  gifts: { customerGift: string; friendGift: string };
  friendVoucher: { token: string | null; expiresAt: string | null; available: boolean };
  services: { id: string; name: string; description: string | null; durationMinutes: number; price: number }[];
  professionals: { id: string; name: string }[];
};

export default function DigitalEnvelopePage({ token }: { token: string }) {
  const [context, setContext] = useState<EnvelopeContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [shareNotice, setShareNotice] = useState("");
  const [shareBusy, setShareBusy] = useState(false);

  useEffect(() => {
    let active = true;
    callPublicEntryAccess<EnvelopeContext>({ action: "envelope-context", token })
      .then((data) => { if (active) setContext(data); })
      .catch(() => { if (active) setError("Este envelope já foi utilizado, expirou ou não está mais disponível."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  const friendUrl = context?.friendVoucher.token ? new URL("/amiga/" + context.friendVoucher.token, window.location.origin).toString() : "";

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
        <p>Compartilhe o convite individual com uma amiga. Ela poderá agendar a primeira visita e receber este mimo.</p>
        {friendUrl ? <div className="friend-voucher-share">
          <button type="button" onClick={async () => {
            try {
              if (navigator.share) await navigator.share({ title: "Um mimo para você", text: "Quero te convidar para conhecer este espaço.", url: friendUrl });
              else { await navigator.clipboard.writeText(friendUrl); setShareNotice("Link copiado. Agora é só enviar para sua amiga."); }
            } catch { setShareNotice("Não foi possível compartilhar automaticamente. Copie o link exibido."); }
          }}><Share2 size={15}/> Compartilhar vale</button>
          <a href={"https://wa.me/?text=" + encodeURIComponent("Quero te convidar para conhecer este espaço e receber um mimo especial: " + friendUrl)} target="_blank" rel="noreferrer">Enviar pelo WhatsApp</a>
          {shareNotice && <small role="status">{shareNotice}</small>}
          <small>Válido até {context.friendVoucher.expiresAt ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: context.business.timezone }).format(new Date(context.friendVoucher.expiresAt)) : "o fim da campanha"}.</small>
          <input aria-label="Link compartilhável do vale da amiga" readOnly value={friendUrl}/>
        </div> : context.friendVoucher.available ? <div className="friend-voucher-share">
          <p className="friend-voucher-share-note">O link já foi emitido anteriormente. Você pode gerar um novo; o anterior deixará de funcionar.</p>
          <button type="button" disabled={shareBusy} onClick={async () => {
            setShareBusy(true); setShareNotice("");
            try {
              const result = await callPublicEntryAccess<{ token: string }>({ action: "friend-issue", token });
              setContext(current => current ? { ...current, friendVoucher: { ...current.friendVoucher, token: result.token } } : current);
              setShareNotice("Novo link gerado. O link anterior foi invalidado.");
            } catch (reason) {
              setShareNotice(reason instanceof Error ? reason.message : "Não foi possível gerar outro link.");
            } finally { setShareBusy(false); }
          }}><Share2 size={15}/> {shareBusy ? "Gerando..." : "Gerar novo link"}</button>
          {shareNotice && <small role="status">{shareNotice}</small>}
        </div> : <p className="friend-voucher-share-note">Este vale já foi utilizado ou expirou.</p>}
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
