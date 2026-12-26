import { useState } from "react";
import "./demo.css";

const segments = [
  { name: "Estúdio de estética", pain: "Acompanhe cada protocolo e saiba quem está na hora da próxima sessão.", service: "Limpeza de pele", days: 30, clients: ["Marina", "Cláudia", "Renata"] },
  { name: "Estúdio de beleza", pain: "Tenha à mão o histórico de cílios, sobrancelhas e unhas de cada cliente.", service: "Manutenção de cílios", days: 20, clients: ["Bianca", "Larissa", "Paula"] },
  { name: "Barbearia", pain: "Lembre o corte de cada cliente e perceba quando ele demora a voltar.", service: "Corte e barba", days: 15, clients: ["Rafael", "Diego", "André"] },
  { name: "Salão de beleza", pain: "Organize cor, corte e tratamentos sem depender da memória da equipe.", service: "Coloração", days: 45, clients: ["Juliana", "Sônia", "Carla"] },
];
const views = ["Clientes", "Histórico", "Retorno"] as const;
const ago = [12, 34, 58];

export default function SolutionDemo() {
  const [segment, setSegment] = useState(0);
  const [view, setView] = useState<(typeof views)[number]>("Clientes");
  const [client, setClient] = useState(0);
  const [added, setAdded] = useState<string[]>([]);
  const s = segments[segment];
  const key = (i: number) => `${segment}-${i}`;
  const last = (i: number) => (added.includes(key(i)) ? 0 : ago[i]);
  const when = (d: number) => (d === 0 ? "hoje" : `há ${d} dias`);

  return (
    <section className="demo section-wrap" id="demonstracao">
      <div className="section-kicker">NA PRÁTICA, NO SEU NEGÓCIO</div>
      <h2>Escolha o seu tipo de negócio.</h2>
      <div className="demo-tabs" role="group" aria-label="Tipo de negócio">
        {segments.map((item, i) => (
          <button key={item.name} aria-pressed={i === segment} onClick={() => { setSegment(i); setClient(0); setView("Clientes"); }}>{item.name}</button>
        ))}
      </div>
      <p className="demo-pain">{s.pain}</p>
      <div className="demo-app">
        <div className="demo-bar">
          <img src="/brand/zorvia-symbol.png" alt="" /><strong>ZORVIA</strong>
          <span>Exemplo com dados fictícios</span>
        </div>
        <div className="demo-views" role="group" aria-label="Telas da demonstração">
          {views.map((v) => <button key={v} aria-pressed={v === view} onClick={() => setView(v)}>{v}{v === "Retorno" && <small>Planejado</small>}</button>)}
        </div>
        {view === "Clientes" && s.clients.map((name, i) => (
          <button className="demo-row" key={name} onClick={() => { setClient(i); setView("Histórico"); }}>
            <b>{name}</b><span>Última visita {when(last(i))}</span>
          </button>
        ))}
        {view === "Histórico" && <>
          <h3>{s.clients[client]}</h3>
          {added.includes(key(client)) && <div className="demo-row"><b>{s.service}</b><span>hoje</span></div>}
          <div className="demo-row"><b>{s.service}</b><span>{when(ago[client])}</span></div>
          <button className="demo-action" disabled={added.includes(key(client))} onClick={() => setAdded([...added, key(client)])}>
            {added.includes(key(client)) ? "Atendimento registrado" : "Registrar atendimento de hoje"}
          </button>
        </>}
        {view === "Retorno" && <>
          <p className="demo-pain">Ideia em planejamento: destacar quem passou de {s.days} dias sem voltar. Ainda não está disponível.</p>
          {s.clients.map((name, i) => last(i) > s.days && <div className="demo-row" key={name}><b>{name}</b><span>{when(last(i))}</span></div>)}
          {s.clients.every((_, i) => last(i) <= s.days) && <p className="demo-pain">Ninguém passou do prazo neste exemplo.</p>}
        </>}
      </div>
      <img className="demo-art" src="/brand/zorvia-logo-horizontal-dark.jpg" alt="ZORVIA: Inteligência que impulsiona negócios" loading="lazy" />
    </section>
  );
}
