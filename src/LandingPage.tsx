import { useEffect, useState } from "react";
import {
  ArrowRight, ArrowUpRight, CalendarDays, CheckCircle2, ChevronDown,
  CircleHelp, Clock3, HeartHandshake, LayoutDashboard, LockKeyhole,
  Menu, MessageCircle, Scissors, ShieldCheck, Sparkles, UsersRound, WandSparkles,
  X, Zap, ChartNoAxesCombined, Gift, Smartphone
} from "lucide-react";
import SolutionDemo from "./SolutionDemo";
import "./landing.css";

const audiences = [
  { icon: Scissors, title: "Salões de beleza", text: "Para equipes que cuidam de diferentes serviços e relações." },
  { icon: Sparkles, title: "Estúdios de unhas", text: "Para profissionais que valorizam cada retorno." },
  { icon: WandSparkles, title: "Clínicas de estética", text: "Para jornadas de cuidado que continuam entre sessões." },
  { icon: UsersRound, title: "Profissionais autônomos", text: "Para quem administra o negócio e atende ao mesmo tempo." },
];
const faqs = [
  { q: "O que é a ZORVIA?", a: "A ZORVIA é uma plataforma BeautyTech em desenvolvimento, criada para ajudar negócios de beleza a organizar o relacionamento com clientes, acompanhar visitas e estruturar iniciativas de fidelização." },
  { q: "Para quais negócios ela está sendo criada?", a: "A primeira etapa é direcionada a salões de beleza, estúdios de unhas, clínicas de estética e profissionais autônomos do setor de beleza e estética humana." },
  { q: "A plataforma já está disponível?", a: "A ZORVIA está em desenvolvimento. O acesso à área de plataforma permite conhecer o fluxo inicial de cadastro e configuração, enquanto os demais módulos são evoluídos gradualmente." },
  { q: "A ZORVIA oferece agendamento, WhatsApp e programa de pontos?", a: "Essas experiências fazem parte da visão de evolução do produto, mas não devem ser consideradas funcionalidades disponíveis até que sejam implementadas e validadas." },
  { q: "Como posso acompanhar a evolução?", a: "Você pode acessar a plataforma e conhecer a experiência inicial. Novas etapas e informações comerciais serão apresentadas conforme estiverem prontas." },
];

function DashboardVisual() {
  return <div className="lp-dashboard" aria-label="Ilustração conceitual de um painel de relacionamento ZORVIA">
    <div className="lp-dash-sidebar"><div className="lp-dash-mark">Z</div><span className="active"><LayoutDashboard size={15}/></span><span><UsersRound size={15}/></span><span><CalendarDays size={15}/></span><span><ChartNoAxesCombined size={15}/></span><span><Gift size={15}/></span></div>
    <div className="lp-dash-main">
      <div className="lp-dash-top"><div><small>VISÃO DO NEGÓCIO</small><b>Seu espaço, em perspectiva.</b></div><div className="lp-avatar">M</div></div>
      <div className="lp-dash-stats"><div><small>CLIENTES</small><strong data-count="1248">1.248</strong><i>Base ilustrativa</i></div><div><small>VISITAS</small><strong data-count="286">286</strong><i>Exemplo visual</i></div><div><small>RELACIONAMENTO</small><strong>Ativo</strong><i>Visão conceitual</i></div></div>
      <div className="lp-dash-chart"><div className="lp-chart-head"><b>Movimento ao longo do tempo</b><span>Exemplo fictício</span></div><div className="lp-chart-bars">{[28,43,35,58,48,69,55,78,64,91,72,100].map((v,i)=><i key={i} style={{height:v+"%"}}/>)}</div><div className="lp-chart-axis"><span>JAN</span><span>FEV</span><span>MAR</span><span>ABR</span><span>MAI</span><span>JUN</span></div></div>
      <div className="lp-dash-bottom"><div><small>JORNADA DA CLIENTE</small><b><span className="lp-dot"/> Histórico em um só lugar</b><p>Relacionamento que acompanha cada etapa.</p></div><div className="lp-mini-ring"><span> Z </span></div></div>
    </div>
    <div className="lp-float-card"><div className="lp-float-icon"><HeartHandshake size={17}/></div><small>RELACIONAMENTO</small><b>Mais proximidade,<br/>mais continuidade.</b><span>Uma visão em construção</span></div>
  </div>;
}

function EcosystemVisual() {
  return <div className="lp-ecosystem"><div className="lp-eco-center">Z</div><div className="lp-eco-node lp-eco-top"><UsersRound/><b>Profissional</b><small>Mais clareza na rotina</small></div><div className="lp-eco-node lp-eco-left"><LayoutDashboard/><b>Plataforma</b><small>Organização do negócio</small></div><div className="lp-eco-node lp-eco-right"><Smartphone/><b>Cliente</b><small>Experiência e proximidade</small></div><div className="lp-eco-orbit"/></div>;
}

export default function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    const root = document.querySelector(".landing-page");
    if (!root) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const revealItems = root.querySelectorAll<HTMLElement>("[data-motion='reveal']");
    if (!reduceMotion && "IntersectionObserver" in window) {
      root.classList.add("motion-ready");
      const revealObserver = new IntersectionObserver((entries, observer) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            (entry.target as HTMLElement).classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      }, { threshold: 0.14, rootMargin: "0px 0px -48px 0px" });
      revealItems.forEach((item) => revealObserver.observe(item));
      const counters = root.querySelectorAll<HTMLElement>("[data-count]");
      const counterObserver = new IntersectionObserver((entries, observer) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const element = entry.target as HTMLElement;
          const target = Number(element.dataset.count || 0);
          const duration = 1150;
          const start = performance.now();
          const frame = (now: number) => {
            const progress = Math.min((now - start) / duration, 1);
            const eased = 1 - Math.pow(1 - progress, 4);
            element.textContent = Math.round(target * eased).toLocaleString("pt-BR");
            if (progress < 1) requestAnimationFrame(frame);
          };
          requestAnimationFrame(frame);
          observer.unobserve(element);
        });
      }, { threshold: 0.7 });
      counters.forEach((counter) => counterObserver.observe(counter));
      return () => {
        revealObserver.disconnect();
        counterObserver.disconnect();
      };
    }
    revealItems.forEach((item) => item.classList.add("is-visible"));
    return undefined;
  }, []);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  return <main className="landing-page" id="inicio">
    <header className="lp-header">
      <a className="lp-brand" href="#inicio" aria-label="ZORVIA início"><span className="lp-brand-symbol">Z</span><span>ZORVIA</span></a>
      <button className="lp-menu-toggle" onClick={() => setMenuOpen(v=>!v)} aria-label={menuOpen ? "Fechar menu" : "Abrir menu"} aria-expanded={menuOpen}>{menuOpen ? <X/> : <Menu/>}</button>
      <nav className={menuOpen ? "lp-nav is-open" : "lp-nav"} aria-label="Navegação principal">
        <a href="#solucao" onClick={()=>setMenuOpen(false)}>Solução</a><a href="#recursos" onClick={()=>setMenuOpen(false)}>Visão do produto</a><a href="#publico" onClick={()=>setMenuOpen(false)}>Para quem</a><a href="#faq" onClick={()=>setMenuOpen(false)}>FAQ</a>
      </nav>
      <a className="lp-header-cta" href="/app">Acessar plataforma <ArrowUpRight size={16}/></a>
    </header>

    <section className="lp-hero" data-motion="hero">
      <div className="lp-hero-glow"/>
      <div className="lp-hero-copy lp-motion-intro">
        <div className="lp-eyebrow"><span/> BEAUTYTECH · RELACIONAMENTO INTELIGENTE</div>
        <h1>Inteligência que transforma <em>negócios de beleza.</em></h1>
        <p>A ZORVIA está sendo construída para ajudar negócios de beleza a organizar o relacionamento com suas clientes, acompanhar visitas e criar oportunidades de retorno.</p>
        <div className="lp-hero-actions"><a className="lp-button-primary" href="/app">Conhecer a plataforma <ArrowRight size={17}/></a><a className="lp-button-quiet" href="#demonstracao">Ver demonstração <span>↓</span></a></div>
        <div className="lp-hero-values"><span><ChartNoAxesCombined/> Gestão inteligente</span><span><Zap/> Tecnologia útil</span><span><HeartHandshake/> Experiência humana</span></div>
      </div>
      <div className="lp-hero-art lp-motion-stage"><div className="lp-hero-halo"/><div className="lp-orbit lp-orbit-a"/><div className="lp-orbit lp-orbit-b"/><div className="lp-orb"><span>Z</span></div><div className="lp-hero-caption"><b>Inteligência que aproxima.</b><small>Relacionamentos melhores começam com visão.</small></div><DashboardVisual/></div>
      <div className="lp-hero-bottom"><span>01 / ZORVIA</span><span>TECNOLOGIA PARA NEGÓCIOS DE BELEZA</span></div>
    </section>

    <section className="lp-proof-strip lp-reveal" data-motion="reveal" aria-label="Princípios da ZORVIA"><div><small>UMA NOVA PERSPECTIVA</small><b>O relacionamento também faz parte da gestão.</b></div><div><UsersRound/><span>Conheça melhor<br/>suas clientes</span></div><div><Clock3/><span>Acompanhe a jornada<br/>de cada visita</span></div><div><HeartHandshake/><span>Construa relações<br/>duradouras</span></div></section>

    <section className="lp-problem-solution" id="solucao">
      <article className="lp-problem lp-reveal" data-motion="reveal"><div className="lp-section-label">O CENÁRIO DE HOJE</div><h2>O cuidado é pessoal.<br/><em>A gestão nem sempre acompanha.</em></h2><p>Quando informações ficam espalhadas entre conversas, anotações e planilhas, acompanhar cada cliente pode se tornar mais difícil.</p><ul><li><X/> Informações descentralizadas</li><li><X/> Histórico difícil de consultar</li><li><X/> Retornos que dependem da memória</li><li><X/> Pouca visibilidade da jornada</li></ul><div className="lp-problem-note">Oportunidades de relacionamento podem passar despercebidas.</div></article>
      <article className="lp-solution lp-reveal" data-motion="reveal"><div className="lp-section-label">A PROPOSTA ZORVIA</div><h2>Uma visão conectada do <em>seu relacionamento.</em></h2><p>Uma plataforma pensada para aproximar gestão, clientes e continuidade em uma experiência simples.</p><div className="lp-solution-list"><span><CheckCircle2/> Organização da base de clientes</span><span><CheckCircle2/> Acompanhamento de visitas</span><span><CheckCircle2/> Estrutura para fidelização</span><span><CheckCircle2/> Inteligência para oportunidades de retorno</span></div><div className="lp-solution-foot">Simples. Humana. Inteligente. ZORVIA.</div><div className="lp-solution-art"><div className="lp-solution-glow"/><div className="lp-solution-tile"><UsersRound/><b>Clientes</b><span>Relacionamento organizado</span></div><div className="lp-solution-tile second"><CalendarDays/><b>Visitas</b><span>Histórico e continuidade</span></div><div className="lp-solution-tile third"><ChartNoAxesCombined/><b>Visão</b><span>Decisões com contexto</span></div></div></article>
    </section>

    <section className="lp-demo-section lp-reveal" data-motion="reveal" id="demonstracao"><div className="lp-section-label">UMA EXPERIÊNCIA PARA EXPLORAR</div><div className="lp-section-heading"><h2>Veja como o relacionamento<br/><em>pode ganhar forma.</em></h2><p>Explore uma demonstração interativa com dados fictícios. Ela ilustra conceitos da experiência em desenvolvimento, não representa dados reais de clientes.</p></div><SolutionDemo/></section>

    <section className="lp-features lp-reveal" data-motion="reveal" id="recursos"><div className="lp-section-label">VISÃO DO PRODUTO</div><div className="lp-section-heading"><h2>Tudo conectado por uma<br/><em>ideia central: relacionamento.</em></h2><p>Uma visão de produto em evolução, organizada em frentes que se complementam.</p></div><div className="lp-feature-grid">
      <article className="lp-feature-card featured lp-reveal" data-motion="reveal"><div className="lp-feature-icon"><UsersRound/></div><small>BASE DA EXPERIÊNCIA</small><h3>Clientes e histórico</h3><p>Uma estrutura para conhecer a jornada, registrar informações e dar contexto a cada novo atendimento.</p><span className="lp-status status-foundation">Fundação em evolução</span></article>
      <article className="lp-feature-card lp-reveal" data-motion="reveal"><div className="lp-feature-icon"><CalendarDays/></div><small>CONTINUIDADE</small><h3>Visitas e retornos</h3><p>Uma visão da frequência de visitas e dos momentos que merecem atenção.</p><span className="lp-status">Em desenvolvimento</span></article>
      <article className="lp-feature-card lp-reveal" data-motion="reveal"><div className="lp-feature-icon"><Gift/></div><small>FIDELIZAÇÃO</small><h3>Experiências de fidelidade</h3><p>Conceitos de reconhecimento e benefícios para fortalecer a relação com cada cliente.</p><span className="lp-status">Planejado</span></article>
      <article className="lp-feature-card lp-reveal" data-motion="reveal"><div className="lp-feature-icon"><MessageCircle/></div><small>RELACIONAMENTO</small><h3>Comunicação inteligente</h3><p>Uma visão futura de jornadas e ações de relacionamento mais oportunas.</p><span className="lp-status">Planejado</span></article>
      <article className="lp-feature-card lp-reveal" data-motion="reveal"><div className="lp-feature-icon"><ChartNoAxesCombined/></div><small>INTELIGÊNCIA</small><h3>Indicadores do negócio</h3><p>Contexto para acompanhar a operação e apoiar decisões comerciais.</p><span className="lp-status">Planejado</span></article>
      <article className="lp-feature-card lp-reveal" data-motion="reveal"><div className="lp-feature-icon"><Smartphone/></div><small>EXPERIÊNCIA</small><h3>Jornada digital da cliente</h3><p>Uma experiência complementar para aproximar o negócio de quem ele atende.</p><span className="lp-status">Visão futura</span></article>
    </div><p className="lp-feature-disclaimer"><ShieldCheck/> Os status indicam a etapa de evolução do produto. Funcionalidades planejadas ainda não estão disponíveis para uso.</p></section>

    <section className="lp-audience lp-reveal" data-motion="reveal" id="publico"><div className="lp-audience-copy"><div className="lp-section-label">FEITA PARA QUEM CUIDA DE PESSOAS</div><h2>Seu trabalho é sobre beleza.<br/><em>Sua gestão também merece atenção.</em></h2><p>A ZORVIA começa pelo universo da beleza e estética humana, respeitando a rotina de quem empreende, atende e constrói relações todos os dias.</p><a href="/app" className="lp-text-link">Conhecer a plataforma <ArrowRight size={16}/></a></div><div className="lp-audience-grid">{audiences.map(({icon:Icon,title,text})=><article key={title}><Icon/><b>{title}</b><span>{text}</span></article>)}</div></section>

    <section className="lp-ecosystem-section lp-reveal" data-motion="reveal"><div className="lp-section-label">UM ECOSSISTEMA EM CONSTRUÇÃO</div><div className="lp-ecosystem-grid"><div><h2>Negócios e pessoas,<br/><em>mais próximos.</em></h2><p>A visão da ZORVIA é criar uma experiência conectada para quem administra o negócio e para quem vive o atendimento.</p><p className="lp-muted">A representação ao lado ilustra a direção futura do ecossistema.</p></div><EcosystemVisual/></div></section>

    <section className="lp-principles lp-reveal" data-motion="reveal"><div className="lp-principles-heading"><div className="lp-section-label">NOSSO COMPROMISSO</div><h2>Tecnologia com propósito.<br/><em>Experiência com intenção.</em></h2></div><div className="lp-principle-list"><div><LockKeyhole/><b>Confiança</b><span>Respeito aos dados e à relação com cada cliente.</span></div><div><Sparkles/><b>Simplicidade</b><span>Uma experiência clara para a rotina real.</span></div><div><HeartHandshake/><b>Humanidade</b><span>Tecnologia que aproxima, sem perder o cuidado.</span></div><div><ChartNoAxesCombined/><b>Evolução</b><span>Construção contínua, com foco no que importa.</span></div></div></section>

    <section className="lp-faq lp-reveal" data-motion="reveal" id="faq"><div className="lp-faq-intro"><div className="lp-section-label">DÚVIDAS FREQUENTES</div><h2>Antes de começar,<br/><em>vamos conversar.</em></h2><p>Informação clara faz parte de uma boa experiência.</p><CircleHelp/></div><div className="lp-faq-list">{faqs.map((item,i)=><article className={openFaq===i?"open":""} key={item.q}><button onClick={()=>setOpenFaq(openFaq===i?null:i)} aria-expanded={openFaq===i}>{item.q}<ChevronDown/></button>{openFaq===i&&<p>{item.a}</p>}</article>)}</div></section>

    <section className="lp-final-cta lp-reveal" data-motion="reveal"><div className="lp-final-glow"/><div className="lp-final-mark">Z</div><div className="lp-section-label">O PRÓXIMO CAPÍTULO COMEÇA AQUI</div><h2>Seu negócio merece uma<br/><em>nova inteligência.</em></h2><p>Conheça a proposta da ZORVIA e acompanhe a evolução de uma nova forma de cuidar dos relacionamentos.</p><a className="lp-button-primary" href="/app">Acessar a plataforma <ArrowRight size={17}/></a><small>Inteligência que impulsiona negócios.</small></section>

    <footer className="lp-footer lp-reveal" data-motion="reveal"><div className="lp-footer-main"><div className="lp-footer-brand"><a className="lp-brand" href="#inicio"><span className="lp-brand-symbol">Z</span><span>ZORVIA</span></a><p>Inteligência que impulsiona negócios.</p><small>BeautyTech para relações que continuam.</small></div><div className="lp-footer-links"><div><b>Explorar</b><a href="#solucao">A solução</a><a href="#recursos">Visão do produto</a><a href="#publico">Para quem</a></div><div><b>Plataforma</b><a href="/app">Acessar</a><a href="#demonstracao">Demonstração</a><a href="#faq">Dúvidas frequentes</a></div><div><b>Contato</b><a href="mailto:contato@zorvia.app">contato@zorvia.app</a><a href="#inicio">Voltar ao início</a></div></div></div><div className="lp-footer-bottom"><span>© {new Date().getFullYear()} ZORVIA. Todos os direitos reservados.</span><span>Produto em desenvolvimento · Brasil</span></div></footer>
  </main>;
}
