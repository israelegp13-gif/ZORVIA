import { useEffect, useState } from "react";
import {
  ArrowRight, ArrowUpRight, CalendarDays, Check, CheckCircle2, ChevronDown,
  Clock3, Gift, Heart, HeartHandshake, Menu, QrCode, Scissors, ShieldCheck,
  Sparkles, UsersRound, X, Zap
} from "lucide-react";
import "./landing.css";

type DemoTab = "agenda" | "fidelidade" | "laco";

const plans = [
  { code: "essencial", name: "Essencial", price: "49,90", description: "O começo organizado para cuidar de cada relação.", features: ["Base de clientes e histórico", "Cartão fidelidade digital", "Registro e acompanhamento de visitas", "0 campanhas Laço Digital"], action: "Começar com Essencial" },
  { code: "profissional", name: "Profissional", price: "99,90", description: "Agenda e experiência digital conectadas.", features: ["Tudo do Essencial", "Agenda e agendamento por QR", "1 campanha Laço Digital", "Até 100 envelopes por campanha"], action: "Escolher Profissional", featured: true },
  { code: "premium", name: "Premium", price: "149,90", description: "Mais estrutura para evoluir o relacionamento.", features: ["Tudo do Profissional", "Até 5 campanhas Laço Digital", "Até 500 envelopes no total por campanha", "Recursos avançados de retorno e lembretes"], action: "Conhecer o Premium" },
];

const faq = [
  { q: "O teste grátis exige cartão?", a: "Não. O período de avaliação é de 14 dias e não solicita cartão para começar. Você escolhe o plano durante a configuração do estabelecimento." },
  { q: "O que acontece depois dos 14 dias?", a: "Você pode continuar com o plano escolhido, seguindo as condições e o valor mensal apresentados. A gestão da assinatura fica disponível na plataforma." },
  { q: "A Agenda e o QR estão em todos os planos?", a: "A Agenda e o agendamento público por QR fazem parte do plano Profissional e do Premium. O Essencial inclui a base de clientes, histórico e fidelidade." },
  { q: "Como funciona o Laço Digital?", a: "O estabelecimento cria uma campanha vinculada a um serviço pago. O mimo fica reservado no agendamento e é entregue após a conclusão e o pagamento do atendimento. A cliente pode compartilhar um vale-amiga, válido por até 30 dias ou até o fim da campanha." },
  { q: "Os exemplos da página são dados reais?", a: "Não. Os nomes e horários das demonstrações são ilustrativos. Não exibimos depoimentos, resultados ou números de clientes sem comprovação." },
];

function Brand({ light = false }: { light?: boolean }) {
  return <a className={`z-brand${light ? " light" : ""}`} href="#inicio" aria-label="ZORVIA início"><span className="z-brand-symbol">Z</span><b>ZORVIA</b><i>.</i></a>;
}

function AgendaMock() {
  const [done, setDone] = useState(false);
  const [day, setDay] = useState(2);
  const days = [{ d: "SEG", n: "12", count: "04" }, { d: "TER", n: "13", count: "06" }, { d: "QUA", n: "14", count: "05" }, { d: "QUI", n: "15", count: "08" }, { d: "SEX", n: "16", count: "07" }, { d: "SÁB", n: "17", count: "09" }, { d: "DOM", n: "18", count: "—" }];
  return <div className="z-app-window agenda-window">
    <div className="z-app-top"><div className="z-app-brand"><span>Z</span><b>ZORVIA</b></div><span className="z-app-context">ESPAÇO DEMONSTRAÇÃO</span><div className="z-app-avatar">E</div></div>
    <div className="z-app-body">
      <div className="z-app-heading"><div><small>QUARTA-FEIRA · 14 DE JANEIRO</small><h3>Agenda do dia</h3></div><span className="z-live-dot">AO VIVO · EXEMPLO</span></div>
      <div className="z-week">{days.map((d,i)=><button key={d.d} onClick={()=>setDay(i)} className={day===i?"active":""}><small>{d.d}</small><b>{d.n}</b><i>{d.count}</i></button>)}</div>
      <div className="z-agenda-summary"><span><i/> PRÓXIMO ATENDIMENTO</span><b>09:30 <em>·</em> Design de sobrancelhas</b><small>Cliente demonstração · Profissional 01</small><button onClick={()=>setDone(!done)}><Check size={14}/>{done?"Check-in concluído":"Confirmar check-in"}</button></div>
      <div className="z-timeline"><div className="z-time"><span>09:00</span><i/></div><div className="z-time selected"><span>09:30</span><i/><div><b>{done?"Check-in realizado":"Design de sobrancelhas"}</b><small>{done?"Atendimento pronto para seguir":"Cliente demonstração · 30 min"}</small></div></div><div className="z-time"><span>10:00</span><i/><div><b>Manutenção de unhas</b><small>Cliente demonstração · 60 min</small></div></div><div className="z-time"><span>11:00</span><i/><div><b>Coloração</b><small>Cliente demonstração · 90 min</small></div></div></div>
    </div>
    <div className="z-window-foot"><span><CalendarDays size={13}/> Agenda panorâmica</span><span><ShieldCheck size={13}/> Dados ilustrativos</span></div>
  </div>;
}

function LoyaltyMock() {
  const [stamps, setStamps] = useState(3);
  return <div className="z-loyalty-demo">
    <div className="z-loyalty-phone"><div className="z-phone-notch"/><div className="z-card-brand"><span>Z</span><b>STUDIO AURA</b><small>FIDELIDADE</small></div><div className="z-card-title">Cada visita<br/><em>tem seu valor.</em></div><p>Seu cuidado, reconhecido a cada encontro.</p><div className="z-stamps">{Array.from({length:5},(_,i)=><span key={i} className={i<stamps?"filled":""}>{i<stamps?<Heart size={16} fill="currentColor"/>:<span>{i+1}</span>}</span>)}</div><div className="z-stamp-progress"><b>{stamps} de 5 visitas</b><span>Exemplo de cartão configurável</span></div><button onClick={()=>setStamps(v=>v>=5?0:v+1)}>{stamps>=5?"Reiniciar demonstração":"Simular nova visita"} <ArrowRight size={13}/></button><small className="z-phone-safe">CARTÃO DIGITAL · EXEMPLO</small></div>
    <div className="z-loyalty-side"><span className="z-demo-kicker">FIDELIDADE QUE APROXIMA</span><h3>Uma experiência que continua depois do atendimento.</h3><p>O cartão digital acompanha as visitas e permite que a cliente consulte seu progresso pelo link compartilhado.</p><div className="z-side-check"><CheckCircle2/> Histórico de visitas conectado</div><div className="z-side-check"><CheckCircle2/> Progresso visível para a cliente</div><div className="z-side-check"><CheckCircle2/> Regras definidas pelo estabelecimento</div></div>
  </div>;
}

function LacoMock() {
  const [opened,setOpened] = useState(false);
  return <div className="z-laco-demo">
    <div className="z-envelope-card"><div className="z-envelope-top"><span><Gift size={14}/> LAÇO DIGITAL</span><small>CAMPANHA DEMONSTRATIVA</small></div><div className="z-envelope-art"><div className="z-envelope-orbit"/><div className="z-envelope-icon"><Gift size={34}/></div><span className="z-envelope-spark s1">✦</span><span className="z-envelope-spark s2">✧</span></div><div className="z-envelope-copy"><small>UM PRESENTE ESPERA POR VOCÊ</small><h3>Seu próximo cuidado<br/><em>vem com um mimo.</em></h3><p>Agende o serviço participante e receba seu presente após concluir e pagar o atendimento.</p></div><button onClick={()=>setOpened(v=>!v)}>{opened?"Envelope visualizado":"Abrir envelope"} <ArrowUpRight size={15}/></button><div className="z-envelope-bottom"><span>RESERVADO NO AGENDAMENTO</span><span>01 / 01</span></div></div>
    <div className="z-laco-steps"><span className="z-demo-kicker">DO PRIMEIRO LAÇO AO PRÓXIMO ENCONTRO</span><div className="z-laco-step"><i>01</i><div><b>Campanha vinculada a um serviço</b><small>O estabelecimento define o mimo e as regras.</small></div></div><div className="z-laco-step"><i>02</i><div><b>Mimo reservado no agendamento</b><small>A reserva acompanha a jornada da cliente.</small></div></div><div className="z-laco-step"><i>03</i><div><b>Entrega após conclusão e pagamento</b><small>O benefício é liberado no momento correto.</small></div></div><div className="z-laco-friend"><HeartHandshake/><span><b>Vale-amiga</b><small>Compartilhável e válido por até 30 dias ou até o fim da campanha.</small></span></div><p className="z-demo-note">{opened?"Demonstração visual aberta.":"Demonstração com conteúdo ilustrativo; regras e disponibilidade dependem do plano."}</p></div>
  </div>;
}

function ProductDemo() {
  const [tab,setTab] = useState<DemoTab>("agenda");
  return <div className="z-demo-shell">
    <div className="z-demo-tabs" role="tablist" aria-label="Demonstrações da ZORVIA">
      <button role="tab" aria-selected={tab==="agenda"} onClick={()=>setTab("agenda")}><CalendarDays/> Agenda panorâmica</button>
      <button role="tab" aria-selected={tab==="fidelidade"} onClick={()=>setTab("fidelidade")}><Heart/> Cartão fidelidade</button>
      <button role="tab" aria-selected={tab==="laco"} onClick={()=>setTab("laco")}><Gift/> Laço Digital</button>
    </div>
    <div className="z-demo-stage" key={tab}>{tab==="agenda"?<AgendaMock/>:tab==="fidelidade"?<LoyaltyMock/>:<LacoMock/>}</div>
    <p className="z-demo-disclaimer"><ShieldCheck size={14}/> Demonstrações interativas com dados fictícios. A disponibilidade de recursos varia conforme o plano.</p>
  </div>;
}

export default function LandingPage() {
  const [menuOpen,setMenuOpen] = useState(false);
  const [faqOpen,setFaqOpen] = useState<number|null>(0);
  useEffect(()=>{
    const root=document.querySelector(".landing-page");
    if(!root) return;
    const reduce=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const items=root.querySelectorAll<HTMLElement>("[data-reveal]");
    if(reduce || !("IntersectionObserver" in window)){items.forEach(el=>el.classList.add("visible"));return;}
    const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add("visible");observer.unobserve(entry.target);}}),{threshold:.12});
    items.forEach(el=>observer.observe(el));
    return ()=>observer.disconnect();
  },[]);
  return <main className="landing-page" id="inicio">
    <header className="z-header"><Brand/><button className="z-menu-toggle" onClick={()=>setMenuOpen(v=>!v)} aria-label={menuOpen?"Fechar menu":"Abrir menu"}>{menuOpen?<X/>:<Menu/>}</button><nav className={menuOpen?"open":""}><a href="#solucao" onClick={()=>setMenuOpen(false)}>A transformação</a><a href="#produto" onClick={()=>setMenuOpen(false)}>Produto</a><a href="#planos" onClick={()=>setMenuOpen(false)}>Planos</a><a href="#duvidas" onClick={()=>setMenuOpen(false)}>Dúvidas</a></nav><a className="z-header-login" href="/app">Entrar <ArrowUpRight size={15}/></a></header>

    <section className="z-hero">
      <div className="z-hero-glow"/><div className="z-hero-copy">
        <span className="z-eyebrow"><i/> BEAUTYTECH PARA NEGÓCIOS QUE QUEREM IR ALÉM</span>
        <h1>Sua agenda em movimento.<br/><em>Suas clientes por perto.</em></h1>
        <p>Organize atendimentos, transforme visitas em relacionamento e crie motivos para suas clientes voltarem. A gestão do seu negócio de beleza em uma experiência conectada.</p>
        <div className="z-hero-actions"><a className="z-button-primary" href="/app?mode=signup">Começar teste grátis <ArrowRight/></a><a className="z-button-ghost" href="#produto">Explorar a experiência <span>↓</span></a></div>
        <div className="z-trial-note"><ShieldCheck size={15}/> 14 dias grátis <i/> Sem cartão de crédito <i/> Sem compromisso</div>
        <div className="z-hero-tags"><span><CalendarDays/> Agenda e organização</span><span><HeartHandshake/> Fidelização</span><span><QrCode/> Jornada digital por QR</span></div>
      </div>
      <div className="z-hero-visual"><div className="z-hero-orbit orbit-one"/><div className="z-hero-orbit orbit-two"/><div className="z-hero-glass-tag tag-top"><span className="tag-dot"/> AGENDA CONECTADA</div><div className="z-hero-glass-tag tag-bottom"><HeartHandshake/><span><b>Relacionamento contínuo</b><small>Da visita ao próximo encontro</small></span></div><AgendaMock/></div>
      <div className="z-hero-bottom"><span>01 — INTELIGÊNCIA QUE IMPULSIONA NEGÓCIOS</span><span>FEITA PARA A BELEZA E A ESTÉTICA HUMANA</span></div>
    </section>

    <section className="z-outcome-strip" data-reveal><div><small>MAIS DO QUE ORGANIZAR HORÁRIOS</small><b>Uma experiência pensada para a cliente voltar.</b></div><span><CalendarDays/> <b>Agenda</b><small>Mais clareza na rotina</small></span><span><Heart/> <b>Fidelidade</b><small>Reconheça cada visita</small></span><span><Gift/> <b>Laço Digital</b><small>Crie novas conexões</small></span></section>

    <section className="z-problem-section" id="solucao"><div className="z-section-intro" data-reveal><span className="z-kicker">O PROBLEMA QUE NINGUÉM QUER NORMALIZAR</span><h2>A cliente vem.<br/><em>Mas será que ela volta?</em></h2><p>Entre um atendimento e outro, a relação pode se perder. A agenda fica cheia de tarefas, o histórico espalhado e o retorno depende de lembrar na hora certa.</p></div><div className="z-problem-grid"><article className="z-problem-card" data-reveal><span className="z-card-index">01 / O DESAFIO</span><div className="z-problem-icon"><Clock3/></div><h3>Quando a cliente some</h3><p>Sem uma visão clara das visitas, fica mais difícil perceber quem está há um tempo sem voltar.</p><span className="z-problem-line"/></article><article className="z-problem-card" data-reveal><span className="z-card-index">02 / A VIRADA</span><div className="z-problem-icon violet"><QrCode/></div><h3>Quando a jornada continua</h3><p>Com QR no balcão, a cliente acessa a experiência digital e pode consultar horários disponíveis para agendar.</p><span className="z-problem-line"/></article><article className="z-problem-card" data-reveal><span className="z-card-index">03 / O VÍNCULO</span><div className="z-problem-icon gold"><HeartHandshake/></div><h3>Quando existe um motivo para voltar</h3><p>Cartão fidelidade e Laço Digital ajudam a transformar cada visita em parte de uma relação maior.</p><span className="z-problem-line"/></article></div></section>

    <section className="z-product-section" id="produto"><div className="z-section-heading" data-reveal><span className="z-kicker">VEJA A ZORVIA EM MOVIMENTO</span><h2>Não é só uma agenda.<br/><em>É uma jornada conectada.</em></h2><p>Explore três experiências reais do produto em demonstrações com dados fictícios.</p></div><ProductDemo/></section>

    <section className="z-qr-section" data-reveal><div className="z-qr-visual"><div className="z-qr-card"><div className="z-qr-top"><span>Z</span><b>SEU ESPAÇO</b></div><div className="z-qr-pattern"><QrCode size={112}/></div><b>Seu próximo horário<br/>começa aqui.</b><small>APONTE A CÂMERA E AGENDE</small></div><div className="z-qr-float"><CheckCircle2/><span><b>Agendamento conectado</b><small>Horários reais da agenda</small></span></div></div><div className="z-qr-copy"><span className="z-kicker">DO BALCÃO PARA O DIGITAL</span><h2>Um QR code.<br/><em>Um novo caminho para agendar.</em></h2><p>Deixe o acesso à agenda ao alcance da cliente. Ela escaneia o QR, escolhe o serviço, seleciona a profissional e consulta os horários disponíveis.</p><ul><li><Check/> Acesso direto pelo celular</li><li><Check/> Escolha de serviço e profissional</li><li><Check/> Disponibilidade conectada à agenda</li></ul><small>Recurso disponível nos planos Profissional e Premium.</small></div></section>

    <section className="z-plans-section" id="planos"><div className="z-section-heading" data-reveal><span className="z-kicker">ESCOLHA O PRÓXIMO PASSO</span><h2>Seu negócio cresce.<br/><em>A ZORVIA acompanha.</em></h2><p>Comece com o essencial e avance quando fizer sentido para sua operação.</p></div><div className="z-plan-grid">{plans.map((plan,i)=><article key={plan.code} className={`z-plan-card${plan.featured?" featured":""}`} data-reveal>{plan.featured&&<span className="z-plan-ribbon">MAIS ESCOLHIDO</span>}<span className="z-plan-index">0{i+1} / PLANO</span><h3>{plan.name}</h3><p>{plan.description}</p><div className="z-plan-price"><small>R$</small><b>{plan.price}</b><span>/ mês</span></div><div className="z-plan-trial"><Sparkles size={14}/> 14 dias grátis · sem cartão</div><ul>{plan.features.map(feature=><li key={feature}><CheckCircle2/>{feature}</li>)}</ul><a className={plan.featured?"z-button-primary":"z-plan-button"} href={`/app?mode=signup&plan=${plan.code}`}>{plan.action}<ArrowRight size={16}/></a></article>)}</div><p className="z-plan-footnote">Valores mensais em reais. O teste é iniciado na configuração do estabelecimento, sujeito à elegibilidade de uma avaliação por negócio.</p></section>

    <section className="z-final-section" data-reveal><div className="z-final-glow"/><div className="z-final-symbol">Z</div><span className="z-kicker">O PRÓXIMO CAPÍTULO DO SEU NEGÓCIO</span><h2>Faça cada visita<br/><em>valer o próximo retorno.</em></h2><p>Menos improviso na gestão. Mais intenção em cada conexão. Comece a experimentar a ZORVIA.</p><a className="z-button-primary" href="/app?mode=signup">Experimentar por 14 dias <ArrowRight/></a><small>Sem cartão de crédito. Sem compromisso.</small></section>

    <section className="z-faq-section" id="duvidas"><div data-reveal><span className="z-kicker">PERGUNTAS FREQUENTES</span><h2>Clareza antes<br/><em>de começar.</em></h2><p>O que você precisa saber para dar o próximo passo.</p></div><div className="z-faq-list">{faq.map((item,i)=><article key={item.q} className={faqOpen===i?"open":""} data-reveal><button onClick={()=>setFaqOpen(faqOpen===i?null:i)} aria-expanded={faqOpen===i}>{item.q}<ChevronDown/></button>{faqOpen===i&&<p>{item.a}</p>}</article>)}</div></section>

    <footer className="z-footer"><div className="z-footer-main"><div><Brand/><p>Inteligência que impulsiona negócios.</p><small>BeautyTech para relações que continuam.</small></div><div className="z-footer-links"><div><b>Explorar</b><a href="#solucao">A transformação</a><a href="#produto">Produto</a><a href="#planos">Planos</a></div><div><b>Plataforma</b><a href="/app">Entrar</a><a href="/app?mode=signup">Criar conta</a></div><div><b>Contato</b><a href="mailto:contato@zorvia.app">contato@zorvia.app</a></div></div></div><div className="z-footer-bottom"><span>© {new Date().getFullYear()} ZORVIA. Todos os direitos reservados.</span><span>BeautyTech · Brasil</span></div></footer>
  </main>;
}
