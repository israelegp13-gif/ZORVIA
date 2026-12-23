import { ArrowUpRight, HeartHandshake, Layers3, Sparkles, Workflow } from "lucide-react";

const pillars = [
  {
    icon: HeartHandshake,
    title: "Relacionamentos que permanecem",
    description: "Organize o contato com seus clientes e construa experiências que dão vontade de voltar.",
  },
  {
    icon: Workflow,
    title: "Rotinas mais inteligentes",
    description: "Prepare o caminho para acompanhar oportunidades e reduzir tarefas repetitivas.",
  },
  {
    icon: Layers3,
    title: "Seu negócio em perspectiva",
    description: "Uma visão organizada da sua carteira para apoiar decisões melhores.",
  },
];

function App() {
  return (
    <main>
      <nav className="topbar" aria-label="Navegação principal">
        <a className="wordmark" href="#inicio" aria-label="ZORVIA início">ZORVIA<span>.</span></a>
        <div className="nav-links">
          <a href="#plataforma">Plataforma</a>
          <a href="#visao">Nossa visão</a>
        </div>
        <a className="nav-cta" href="#plataforma">Conheça a proposta <ArrowUpRight size={16} /></a>
      </nav>

      <section className="hero" id="inicio">
        <div className="hero-glow" aria-hidden="true" />
        <div className="hero-content">
          <div className="eyebrow"><Sparkles size={14} /> BEAUTYTECH • RELACIONAMENTO INTELIGENTE</div>
          <h1>O futuro dos<br /><span>relacionamentos</span><br />começa aqui.</h1>
          <p className="hero-copy">Tecnologia para aproximar negócios e pessoas. Uma nova forma de cuidar dos relacionamentos que fazem sua marca crescer.</p>
          <a className="primary-cta" href="#plataforma">Explore a visão ZORVIA <ArrowUpRight size={18} /></a>
          <div className="hero-note"><span className="status-dot" /> Construindo uma nova experiência para o mercado da beleza.</div>
        </div>
        <div className="orbital-art" aria-hidden="true">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="orbit orbit-three" />
          <div className="core"><span>Z</span></div>
          <i className="spark spark-a" /><i className="spark spark-b" /><i className="spark spark-c" />
        </div>
        <div className="hero-index">01 <span>/</span> 03</div>
      </section>

      <section className="intro section-wrap" id="visao">
        <div className="section-kicker">UMA NOVA LÓGICA DE CRESCIMENTO</div>
        <div className="intro-grid">
          <h2>Mais do que atrair clientes.<br /><em>Crie motivos para eles voltarem.</em></h2>
          <p>Negócios de beleza são feitos de confiança, cuidado e continuidade. A ZORVIA nasce para transformar esses relacionamentos em uma parte mais inteligente e organizada da operação.</p>
        </div>
      </section>

      <section className="platform section-wrap" id="plataforma">
        <div className="section-kicker">A VISÃO DA PLATAFORMA</div>
        <div className="platform-heading">
          <h2>Relacionamento no centro.<br /><span>Inteligência em cada conexão.</span></h2>
          <p>Uma plataforma em construção, pensada para acompanhar a jornada entre cada negócio e as pessoas que escolhem seus serviços.</p>
        </div>
        <div className="pillar-grid">
          {pillars.map(({ icon: Icon, title, description }, index) => (
            <article className="pillar-card" key={title}>
              <div className="pillar-top"><span>0{index + 1}</span><Icon size={21} strokeWidth={1.6} /></div>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>

      <footer className="footer">
        <a className="wordmark" href="#inicio">ZORVIA<span>.</span></a>
        <p>O futuro dos relacionamentos começa aqui.</p>
        <span>© {new Date().getFullYear()} ZORVIA. Todos os direitos reservados.</span>
      </footer>
    </main>
  );
}

export default App;
