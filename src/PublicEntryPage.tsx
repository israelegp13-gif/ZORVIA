import { useEffect, useState } from "react";
import { LoaderCircle, Scissors, UserRound, Clock3, Sparkles, MapPin, ShieldCheck, Star, CalendarDays, Phone, Heart, Send, ArrowRight } from "lucide-react";
import { callPublicEntryAccess } from "./lib/public-entry-api";
import PublicBookingFlow from "./PublicBookingFlow";
import PublicQueueFlow from "./PublicQueueFlow";
import "./public-entry.css";

type Service = { id: string; name: string; description: string | null; durationMinutes: number; price: number; photoUrl: string | null };
type Context = {
  business: { name: string; logoUrl: string | null; coverUrl: string | null; timezone: string; specialty: string; bio: string; isVerified: boolean; address: string | null; phone: string | null; whatsapp: string | null };
  services: Service[];
  professionals: { id: string; name: string }[];
  portfolio: { id: string; imageUrl: string; caption: string }[];
  reviews: { items: { rating: number; body: string; createdAt: string }[]; count: number; average: number | null };
  loyaltyProgram: { active: boolean; name: string; description: string | null } | null;
  digitalProgram?: { active: boolean; campaigns: { name: string; startsOn: string; endsOn: string; customerGift: string; friendGift: string }[] } | null;
};
type Tab = "services" | "portfolio" | "reviews" | "about";
const money = (value: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);

export default function PublicEntryPage({ token }: { token: string }) {
  const [context, setContext] = useState<Context | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("services");
  const [selectedServiceId, setSelectedServiceId] = useState("");

  useEffect(() => {
    let active = true;
    callPublicEntryAccess<Context>({ action: "context", token })
      .then((data) => { if (active) setContext(data); })
      .catch(() => { if (active) setError("Este link não está disponível. Peça ao estabelecimento um novo QR Code."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  function chooseService(id: string) {
    setSelectedServiceId(id);
    window.setTimeout(() => document.getElementById("agendar")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }), 30);
  }

  if (loading) return <main className="entry-state"><LoaderCircle className="spin" size={26}/><span>Carregando o espaço...</span></main>;
  if (error || !context) return <main className="entry-state"><div className="entry-error"><Sparkles size={28}/><h1>Link indisponível</h1><p>{error}</p><a href="/">Conheça a ZORVIA</a></div></main>;

  const business = context.business;
  const contactDigits = (business.whatsapp || business.phone || "").replace(/\D/g, "");
  const contactUrl = contactDigits.length >= 10 ? `https://wa.me/${contactDigits.startsWith("55") ? contactDigits : "55" + contactDigits}?text=${encodeURIComponent("Olá! Gostaria de saber mais sobre os programas de relacionamento do estabelecimento.")}` : "";
  const tabs: { id: Tab; label: string }[] = [
    { id: "services", label: "Serviços" },
    { id: "portfolio", label: "Portfólio" },
    { id: "reviews", label: "Avaliações" },
    { id: "about", label: "Sobre" },
  ];

  return <main className="entry-page entry-showcase">
    <header className="entry-top"><a href="/" className="entry-brand">ZORVIA<span>.</span></a><a href="#fila" className="entry-top-checkin">Já estou no salão</a></header>
    <section className="showcase-hero" style={business.coverUrl ? { backgroundImage: "linear-gradient(180deg,rgba(23,19,33,.28),rgba(23,19,33,.92)),url(" + JSON.stringify(business.coverUrl) + ")" } : undefined}>
      <div className="showcase-hero-glow"/>
      <div className="showcase-business-avatar">{business.logoUrl ? <img src={business.logoUrl} alt={"Logo " + business.name}/> : <Sparkles size={28}/>}</div>
      <span className="entry-kicker">SEU PRÓXIMO MOMENTO COMEÇA AQUI</span>
      <h1>{business.name}</h1>
      {business.specialty && <p className="showcase-specialty">{business.specialty}</p>}
      {business.isVerified && <span className="showcase-verified"><ShieldCheck size={14}/> Estabelecimento verificado</span>}
      {business.address && <p className="showcase-location"><MapPin size={15}/>{business.address}</p>}
    </section>

    <nav className="entry-program-shortcuts" aria-label="Ações rápidas">
      <a className="entry-program-shortcut primary" href="#agendar"><CalendarDays size={17}/> Agendar <ArrowRight size={15}/></a>
      {context.loyaltyProgram?.active && <a className="entry-program-shortcut" href="#fidelidade"><Heart size={17}/> Meu cartão fidelidade <ArrowRight size={15}/></a>}
      {context.digitalProgram?.active && <a className="entry-program-shortcut" href="#laco-digital"><Send size={17}/> Laço Digital <ArrowRight size={15}/></a>}
    </nav>

    <nav className="showcase-tabs" aria-label="Informações do estabelecimento">
      {tabs.map((item) => <button type="button" key={item.id} className={tab === item.id ? "active" : ""} aria-pressed={tab === item.id} onClick={() => setTab(item.id)}>{item.label}{item.id === "reviews" && context.reviews.count > 0 ? <small>{context.reviews.count}</small> : null}</button>)}
    </nav>

    {tab === "services" && <section className="entry-section showcase-tab-panel">
      <div className="entry-section-head"><span>01 / CATÁLOGO</span><h2>Serviços</h2><p>Escolha o cuidado que combina com seu momento.</p></div>
      {context.services.length ? <div className="showcase-service-grid">{context.services.map((service) => <article className="showcase-service-card" key={service.id}>
        {service.photoUrl ? <img className="showcase-service-photo" src={service.photoUrl} alt={service.name}/> : <div className="showcase-service-photo-placeholder"><Scissors size={23}/></div>}
        <div className="showcase-service-copy"><h3>{service.name}</h3>{service.description && <p>{service.description}</p>}
          <div className="showcase-service-meta"><span><Clock3 size={14}/>{service.durationMinutes} min</span><strong>A partir de {money(Number(service.price))}</strong></div>
          <button type="button" onClick={() => chooseService(service.id)}>Escolher serviço <CalendarDays size={15}/></button>
        </div>
      </article>)}</div> : <div className="entry-empty">O catálogo está sendo preparado. Volte em breve.</div>}
      {context.professionals.length > 0 && <div className="showcase-team"><div className="entry-section-head"><span>02 / EQUIPE</span><h2>Quem cuida de você</h2></div><div className="entry-team-grid">{context.professionals.map((person) => <article className="entry-professional" key={person.id}><span><UserRound size={19}/></span><strong>{person.name}</strong></article>)}</div></div>}
    </section>}

    {tab === "portfolio" && <section className="entry-section showcase-tab-panel"><div className="entry-section-head"><span>02 / PORTFÓLIO</span><h2>Nosso trabalho</h2><p>Um pouco do cuidado e da criatividade deste espaço.</p></div>
      {context.portfolio.length ? <div className="showcase-portfolio-public">{context.portfolio.map((item) => <figure key={item.id}><img src={item.imageUrl} alt={item.caption || "Trabalho do estabelecimento"}/>{item.caption && <figcaption>{item.caption}</figcaption>}</figure>)}</div> : <div className="showcase-empty-public"><Sparkles size={24}/><h3>Novidades em breve</h3><p>Este espaço está preparando uma seleção especial de trabalhos.</p></div>}
    </section>}

    {tab === "reviews" && <section className="entry-section showcase-tab-panel"><div className="entry-section-head"><span>03 / AVALIAÇÕES</span><h2>Experiências reais</h2><p>Relatos enviados após atendimentos concluídos.</p></div>
      {context.reviews.count > 0 ? <><div className="showcase-rating-summary"><strong>{Number(context.reviews.average ?? 0).toLocaleString("pt-BR",{minimumFractionDigits:1,maximumFractionDigits:1})}</strong><span>{[1,2,3,4,5].map((n) => <Star key={n} size={16} fill={n <= Math.round(context.reviews.average ?? 0) ? "currentColor" : "none"}/>)}</span><small>{context.reviews.count} {context.reviews.count === 1 ? "avaliação verificada" : "avaliações verificadas"}</small></div><div className="showcase-review-list">{context.reviews.items.map((review,index) => <article key={index}><div className="showcase-review-stars">{[1,2,3,4,5].map((n) => <Star key={n} size={14} fill={n <= review.rating ? "currentColor" : "none"}/>)}</div>{review.body && <p>{review.body}</p>}<small>Atendimento concluído · {new Date(review.createdAt).toLocaleDateString("pt-BR")}</small></article>)}</div></> : <div className="showcase-empty-public"><ShieldCheck size={25}/><h3>As primeiras experiências estão a caminho</h3><p>Ainda não há avaliações publicadas. Só exibimos opiniões vinculadas a atendimentos reais e concluídos.</p></div>}
    </section>}

    {tab === "about" && <section className="entry-section showcase-tab-panel"><div className="entry-section-head"><span>04 / SOBRE</span><h2>Um espaço para você</h2></div>
      {business.bio ? <p className="showcase-about-bio">{business.bio}</p> : <p className="showcase-about-bio">Conheça nossos serviços e profissionais. Será um prazer receber você.</p>}
      <div className="showcase-about-details">{business.address && <div><MapPin size={18}/><span><strong>Localização</strong>{business.address}</span></div>}{(business.phone || business.whatsapp) && <div><Phone size={18}/><span><strong>Contato</strong>{business.whatsapp || business.phone}</span></div>}{business.isVerified && <div><ShieldCheck size={18}/><span><strong>Confiança</strong>Estabelecimento verificado pela ZORVIA</span></div>}</div>
      {business.address && <a className="showcase-map-link" href={"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(business.address)} target="_blank" rel="noreferrer">Ver localização no mapa <MapPin size={15}/></a>}
    </section>}

    {context.loyaltyProgram?.active && <section className="entry-program-card" id="fidelidade">
      <div className="entry-program-icon"><Heart size={20}/></div>
      <div className="entry-program-copy"><span>FIDELIDADE</span><h2>Meu cartão fidelidade</h2><p>{context.loyaltyProgram.name}. Consulte seu progresso e suas conquistas pelo link pessoal compartilhado pelo estabelecimento.</p></div>
      {contactUrl ? <a href={contactUrl} target="_blank" rel="noreferrer">Solicitar meu cartão <ArrowRight size={15}/></a> : <small>Peça seu link pessoal diretamente à equipe.</small>}
    </section>}

    {context.digitalProgram?.active && <section className="entry-program-card entry-program-digital" id="laco-digital">
      <div className="entry-program-icon"><Send size={20}/></div>
      <div className="entry-program-copy"><span>LAÇO DIGITAL</span><h2>Experiências especiais</h2><p>Campanhas ativas deste estabelecimento. Consulte a equipe para receber seu envelope digital e conhecer as condições.</p></div>
      <div className="entry-program-campaigns">{context.digitalProgram.campaigns.map((campaign) => <article key={campaign.name + campaign.startsOn}><strong>{campaign.name}</strong><span>Seu mimo: {campaign.customerGift}</span><span>Para uma amiga: {campaign.friendGift}</span><small>Válida de {new Date(campaign.startsOn + "T12:00:00").toLocaleDateString("pt-BR")} até {new Date(campaign.endsOn + "T12:00:00").toLocaleDateString("pt-BR")}</small></article>)}</div>
      {contactUrl && <a href={contactUrl} target="_blank" rel="noreferrer">Quero conhecer o Laço Digital <ArrowRight size={15}/></a>}
    </section>}

    <PublicBookingFlow token={token} services={context.services} professionals={context.professionals} timezone={business.timezone} loyaltyProgram={context.loyaltyProgram} initialServiceId={selectedServiceId}/>
    <PublicQueueFlow token={token} services={context.services} professionals={context.professionals}/>
    <footer className="entry-footer"><span>Uma experiência de relacionamento impulsionada por <strong>ZORVIA</strong></span><small>Informações e avaliações exibidas conforme os registros reais do estabelecimento.</small></footer>
  </main>;
}
