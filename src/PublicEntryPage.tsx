import { useEffect, useState } from "react";
import { LoaderCircle, Scissors, UserRound, Clock3, Sparkles } from "lucide-react";
import { callPublicEntryAccess } from "./lib/public-entry-api";
import PublicBookingFlow from "./PublicBookingFlow";
import PublicQueueFlow from "./PublicQueueFlow";
import "./public-entry.css";
type Context = {
 business: { name: string; logoUrl: string | null; timezone: string };
 services: { id: string; name: string; description: string | null; durationMinutes: number; price: number }[];
 professionals: { id: string; name: string }[];
 loyaltyProgram: { active: boolean; name: string; description: string | null } | null;
};
const money = (value:number) => new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(value);
export default function PublicEntryPage({token}:{token:string}) {
 const [context,setContext]=useState<Context|null>(null);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 useEffect(()=>{
  let active=true;
  callPublicEntryAccess<Context>({action:"context",token}).then(data=>{if(active)setContext(data);})
   .catch(()=>{if(active)setError("Este link não está disponível. Peça ao estabelecimento um novo QR Code.");})
   .finally(()=>{if(active)setLoading(false);});
  return ()=>{active=false;};
 },[token]);
 if(loading) return <main className="entry-state"><LoaderCircle className="spin" size={26}/><span>Carregando o espaço...</span></main>;
 if(error||!context) return <main className="entry-state"><div className="entry-error"><Sparkles size={28}/><h1>Link indisponível</h1><p>{error}</p><a href="/">Conheça a ZORVIA</a></div></main>;
 return <main className="entry-page">
  <header className="entry-top"><a href="/" className="entry-brand">ZORVIA<span>.</span></a><span>ESPAÇO DE BELEZA</span></header>
  <section className="entry-hero">
   <div className="entry-orb" aria-hidden="true"/>
   <div className="entry-business-mark">{context.business.logoUrl?<img src={context.business.logoUrl} alt=""/>:<Sparkles size={25}/>}</div>
   <span className="entry-kicker">BEM-VINDA AO NOSSO ESPAÇO</span>
   <h1>{context.business.name}</h1>
   <p>Conheça nossos serviços e profissionais. Será um prazer receber você.</p>
  </section>
  <section className="entry-section"><div className="entry-section-head"><span>01 / CATÁLOGO</span><h2>Serviços disponíveis</h2><p>Escolha o cuidado que combina com seu momento.</p></div>
   {context.services.length?<div className="entry-service-grid">{context.services.map(s=><article className="entry-service" key={s.id}><div className="entry-service-icon"><Scissors size={18}/></div><h3>{s.name}</h3>{s.description&&<p>{s.description}</p>}<div className="entry-service-meta"><span><Clock3 size={14}/>{s.durationMinutes} min</span><strong>{money(Number(s.price))}</strong></div></article>)}</div>:<div className="entry-empty">O catálogo está sendo preparado. Volte em breve.</div>}
  </section>
  <section className="entry-section entry-team"><div className="entry-section-head"><span>02 / EQUIPE</span><h2>Quem cuida de você</h2><p>Conheça as profissionais deste espaço.</p></div>
   {context.professionals.length?<div className="entry-team-grid">{context.professionals.map(p=><article className="entry-professional" key={p.id}><span><UserRound size={19}/></span><strong>{p.name}</strong></article>)}</div>:<div className="entry-empty">Nossa equipe estará disponível em breve.</div>}
  </section>
  <PublicBookingFlow token={token} services={context.services} professionals={context.professionals} timezone={context.business.timezone} loyaltyProgram={context.loyaltyProgram}/>
  <PublicQueueFlow token={token} services={context.services} professionals={context.professionals}/>
  <footer className="entry-footer"><span>Uma experiência de relacionamento impulsionada por <strong>ZORVIA</strong></span><small>Esta página apresenta apenas informações públicas do estabelecimento.</small></footer>
 </main>;
}
