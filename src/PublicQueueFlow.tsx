import { useState, type FormEvent } from "react";
import { CheckCircle2, Clock3, LoaderCircle, ShieldCheck, Users } from "lucide-react";
import { callPublicEntryAccess } from "./lib/public-entry-api";
import "./public-queue.css";

type Service = { id: string; name: string; durationMinutes: number; price: number };
type Professional = { id: string; name: string };
type QueueResult = { queue: { reference: string; queueDate: string; position: number; status: string } };

export default function PublicQueueFlow({ token, services, professionals }: {
  token: string; services: Service[]; professionals: Professional[];
}) {
  const [serviceId, setServiceId] = useState("");
  const [professionalId, setProfessionalId] = useState("");
  const [name, setName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<QueueResult | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID().replace(/-/g, ""));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!serviceId || !consent) return;
    setBusy(true);
    setError("");
    try {
      const response = await callPublicEntryAccess<QueueResult>({
        action: "queue", token, serviceId, professionalId: professionalId || null,
        customerName: name.trim(), whatsapp, queueConsent: true, idempotencyKey,
      });
      setResult(response);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível entrar na fila.");
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return <section className="public-queue-confirmation" aria-live="polite">
      <div className="public-queue-confirm-icon"><CheckCircle2 size={28}/></div>
      <span className="booking-kicker">CHECK-IN REGISTRADO</span>
      <h2>Você entrou na fila de hoje.</h2>
      <p>A equipe recebeu seu pedido. Sua posição ainda depende da validação e atribuição de uma profissional.</p>
      <div className="public-queue-ticket">
        <span>SUA POSIÇÃO</span><strong>#{result.queue.position}</strong>
        <small>Senha {result.queue.reference.slice(0, 8).toUpperCase()}</small>
      </div>
      <p className="public-queue-caveat">A entrada na fila não confirma um horário nem garante atendimento. Aguarde a confirmação da equipe no estabelecimento.</p>
      <button type="button" className="booking-reset" onClick={() => {
        setResult(null); setConsent(false); setIdempotencyKey(crypto.randomUUID().replace(/-/g, ""));
      }}>Voltar à página do estabelecimento</button>
    </section>;
  }

  return <section className="public-queue-section" id="fila">
    <div className="booking-section-head">
      <span>04 / CHECK-IN PRESENCIAL</span>
      <h2>Entrar na fila de hoje</h2>
      <p>Escaneou o QR no estabelecimento? Faça seu check-in e aguarde a equipe validar o atendimento.</p>
    </div>
    <form className="public-queue-form" onSubmit={submit}>
      <div className="public-queue-note"><Users size={18}/><span>Você entra na fila sem ocupar um horário da agenda. A equipe confirma a profissional e o horário antes de criar o atendimento.</span></div>
      <label>Serviço desejado
        <select value={serviceId} onChange={(event) => setServiceId(event.target.value)} required>
          <option value="">Selecione um serviço</option>
          {services.map((service) => <option key={service.id} value={service.id}>{service.name} · {service.durationMinutes} min</option>)}
        </select>
      </label>
      <label>Preferência de profissional <span className="public-queue-optional">(opcional)</span>
        <select value={professionalId} onChange={(event) => setProfessionalId(event.target.value)}>
          <option value="">Sem preferência</option>
          {professionals.map((professional) => <option key={professional.id} value={professional.id}>{professional.name}</option>)}
        </select>
      </label>
      <label>Seu nome
        <input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" maxLength={120} required placeholder="Nome completo"/>
      </label>
      <label>WhatsApp com DDD
        <input type="tel" inputMode="tel" autoComplete="tel" value={whatsapp} onChange={(event) => setWhatsapp(event.target.value)} maxLength={30} required placeholder="(00) 00000-0000"/>
      </label>
      <label className="public-queue-consent">
        <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} required/>
        <span>Autorizo o uso destes dados para registrar meu check-in e organizar a fila de atendimento de hoje. Este aceite não autoriza mensagens de marketing.</span>
      </label>
      {error && <div className="form-alert error" role="alert">{error}</div>}
      <button className="booking-submit" type="submit" disabled={busy || !serviceId || !consent}>
        {busy ? <><LoaderCircle className="spin" size={17}/> Registrando...</> : <>Fazer check-in na fila <Clock3 size={17}/></>}
      </button>
      <p className="booking-security-note"><ShieldCheck size={14}/> Seus dados ficam restritos ao estabelecimento e não são exibidos publicamente.</p>
    </form>
  </section>;
}
