import { useEffect, useMemo, useState, type FormEvent } from "react";
import { CalendarDays, CheckCircle2, Clock3, LoaderCircle, ShieldCheck, Sparkles } from "lucide-react";
import { callPublicEntryAccess } from "./lib/public-entry-api";

type Service = { id: string; name: string; description: string | null; durationMinutes: number; price: number };
type Professional = { id: string; name: string };
type LoyaltyProgram = { active: boolean; name: string; description: string | null } | null;
type BookingResult = {
  booking: { reference: string; startsAt: string; endsAt: string; serviceName: string; professionalName: string; durationMinutes: number; price: number; timezone: string };
  loyaltyCardPath: string | null;
  giftReserved?: boolean;
  newCustomerConversion?: boolean;
};
function dateInZone(timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}
function dateAfter(day: string, amount: number) {
  const date = new Date(day + "T12:00:00");
  date.setDate(date.getDate() + amount);
  return date.toISOString().slice(0, 10);
}
function money(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}
function timeLabel(value: string, timezone: string) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: timezone, hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}
function dateLabel(value: string, timezone: string) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: timezone, weekday: "long", day: "2-digit", month: "long" }).format(new Date(value));
}
export default function PublicBookingFlow({ token, services, professionals, timezone, loyaltyProgram, envelopeMode = false, customerGift, friendMode = false, initialServiceId = "" }: {
  token: string; services: Service[]; professionals: Professional[]; timezone: string; loyaltyProgram: LoyaltyProgram; envelopeMode?: boolean; customerGift?: string; friendMode?: boolean; initialServiceId?: string;
}) {
  const today = useMemo(() => dateInZone(timezone || "America/Sao_Paulo"), [timezone]);
  const [day, setDay] = useState(today);
  const [serviceId, setServiceId] = useState(initialServiceId);\n  useEffect(() => { if (initialServiceId) setServiceId(initialServiceId); }, [initialServiceId]);
  const [professionalId, setProfessionalId] = useState("");
  const [slots, setSlots] = useState<{ startsAt: string }[]>([]);
  const [selectedSlot, setSelectedSlot] = useState("");
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [name, setName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [bookingConsent, setBookingConsent] = useState(false);
  const [loyaltyConsent, setLoyaltyConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [reminderConsent, setReminderConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<BookingResult | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID().replace(/-/g, ""));

  useEffect(() => {
    if (!serviceId) { setSlots([]); setSelectedSlot(""); return; }
    let active = true;
    setLoadingSlots(true); setError(""); setSelectedSlot("");
    callPublicEntryAccess<{ slots: { startsAt: string }[] }>({
      action: friendMode ? "friend-availability" : envelopeMode ? "envelope-availability" : "availability", token, serviceId, professionalId: professionalId || null, day,
    }).then((result) => { if (active) setSlots(result.slots ?? []); })
      .catch((reason: unknown) => { if (active) { setSlots([]); setError(reason instanceof Error ? reason.message : "Não foi possível consultar os horários."); } })
      .finally(() => { if (active) setLoadingSlots(false); });
    return () => { active = false; };
  }, [token, serviceId, professionalId, day, envelopeMode, friendMode]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!serviceId || !selectedSlot || !bookingConsent) return;
    setBusy(true); setError("");
    try {
      const result = await callPublicEntryAccess<BookingResult>({
        action: friendMode ? "friend-book" : envelopeMode ? "envelope-book" : "book", token, serviceId, professionalId: professionalId || null,
        startsAt: selectedSlot, customerName: name.trim(), whatsapp,
        bookingConsent: true, loyaltyConsent: Boolean(loyaltyProgram?.active && loyaltyConsent),
        marketingConsent, reminderConsent, idempotencyKey,
      });
      setConfirmation(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível confirmar o agendamento.");
    } finally { setBusy(false); }
  }

  if (confirmation) {
    const booking = confirmation.booking;
    return <section className="booking-confirmation" aria-live="polite">
      <div className="booking-confirm-icon"><CheckCircle2 size={30} /></div>
      <span className="booking-kicker">{friendMode ? "VALE DA AMIGA UTILIZADO" : envelopeMode ? "MIMO RESERVADO" : "AGENDAMENTO CONFIRMADO"}</span>
      <h2>{friendMode ? "Seu primeiro momento já tem data." : envelopeMode ? "Seu presente tem hora marcada." : "Seu momento já tem data."}</h2>
      <p className="booking-confirm-intro">{friendMode ? "Seu agendamento foi confirmado e o estabelecimento poderá identificar você como cliente no CRM. A participação na fidelidade depende da autorização opcional abaixo." : envelopeMode ? "Seu agendamento foi confirmado e o mimo está reservado para ser entregue após a conclusão e o pagamento do serviço." : "O estabelecimento recebeu seu agendamento. Guarde esta confirmação para consultar os detalhes."}</p>
      {(envelopeMode || friendMode) && customerGift && <div className="envelope-reserved-gift"><Sparkles size={18}/><div><strong>Seu mimo</strong><span>{customerGift}</span></div></div>}
      <div className="booking-confirm-details">
        <div><span>Serviço</span><strong>{booking.serviceName}</strong></div>
        <div><span>Profissional</span><strong>{booking.professionalName}</strong></div>
        <div><span>Data</span><strong>{dateLabel(booking.startsAt, booking.timezone)}</strong></div>
        <div><span>Horário</span><strong>{timeLabel(booking.startsAt, booking.timezone)} · {booking.durationMinutes} min</strong></div>
        <div><span>Valor informado</span><strong>{money(Number(booking.price))}</strong></div>
      </div>
      <p className="booking-reference">Código de confirmação: <strong>{booking.reference.slice(0, 8).toUpperCase()}</strong></p>
      {confirmation.newCustomerConversion !== undefined && <p className="booking-reference">{confirmation.newCustomerConversion ? "Sua primeira visita foi registrada como uma nova cliente indicada." : "Seu cadastro já existia neste estabelecimento; esta visita não será contabilizada como nova conversão."}</p>}
      {confirmation.loyaltyCardPath && <div className="booking-card-received">
        <div className="booking-card-heading"><Sparkles size={18} /><div><strong>Seu cartão digital está pronto</strong><span>Você aderiu ao programa de fidelidade deste espaço.</span></div></div>
        <iframe title="Cartão digital de fidelidade" src={confirmation.loyaltyCardPath} loading="lazy" />
        <a href={confirmation.loyaltyCardPath} target="_blank" rel="noreferrer">Abrir cartão em uma nova tela</a>
      </div>}
      <button type="button" className="booking-reset" onClick={() => { setConfirmation(null); setSelectedSlot(""); setIdempotencyKey(crypto.randomUUID().replace(/-/g, "")); }}>Voltar à página do estabelecimento</button>
    </section>;
  }

  return <section className="booking-section" id="agendar">
    <div className="booking-section-head"><span>{friendMode ? "LAÇO DIGITAL / VALE DA AMIGA" : envelopeMode ? "LAÇO DIGITAL / SEU PRESENTE" : "03 / AGENDAMENTO"}</span><h2>{friendMode ? "Agende sua primeira visita" : envelopeMode ? "Escolha quando receber seu mimo" : "Reserve seu horário"}</h2><p>{friendMode ? "Escolha um serviço participante e um horário livre. O vale é individual e pode ser utilizado uma única vez." : envelopeMode ? "Selecione um serviço elegível e um horário real na agenda. Seu mimo fica reservado até a conclusão do atendimento e pagamento." : "Escolha o serviço, encontre um horário livre e confirme seus dados."}</p></div>
    <form className="booking-form" onSubmit={submit}>
      <div className="booking-field">
        <label htmlFor="booking-service">1. Serviço</label>
        <select id="booking-service" value={serviceId} onChange={(event) => setServiceId(event.target.value)} required>
          <option value="">Selecione um serviço</option>
          {services.map((service) => <option key={service.id} value={service.id}>{service.name} · {service.durationMinutes} min · {money(Number(service.price))}</option>)}
        </select>
      </div>
      <div className="booking-field">
        <label htmlFor="booking-professional">2. Profissional</label>
        <select id="booking-professional" value={professionalId} onChange={(event) => setProfessionalId(event.target.value)}>
          <option value="">Sem preferência</option>
          {professionals.map((professional) => <option key={professional.id} value={professional.id}>{professional.name}</option>)}
        </select>
        <small>Sem preferência: o sistema seleciona uma profissional elegível com horário livre.</small>
      </div>
      <div className="booking-field">
        <label htmlFor="booking-day">3. Data</label>
        <div className="booking-date-input"><CalendarDays size={17}/><input id="booking-day" type="date" min={today} max={dateAfter(today, 60)} value={day} onChange={(event) => setDay(event.target.value)} required /></div>
      </div>
      <div className="booking-slots-block">
        <div className="booking-slots-heading"><label>4. Horários disponíveis</label>{serviceId && <span>{loadingSlots ? "Consultando agenda..." : `${slots.length} opções`}</span>}</div>
        {!serviceId ? <p className="booking-helper">Selecione um serviço para consultar os horários.</p> :
          loadingSlots ? <div className="booking-loading"><LoaderCircle className="spin" size={18}/> Verificando horários livres...</div> :
          slots.length ? <div className="booking-slot-grid">{slots.map((slot) => <button type="button" key={slot.startsAt} className={selectedSlot === slot.startsAt ? "booking-slot selected" : "booking-slot"} aria-pressed={selectedSlot === slot.startsAt} onClick={() => setSelectedSlot(slot.startsAt)}><Clock3 size={14}/>{timeLabel(slot.startsAt, timezone)}</button>)}</div> :
          <p className="booking-helper">Não encontramos horários livres nesta data. Tente outro dia ou profissional.</p>}
      </div>
      <div className="booking-divider"/>
      <div className="booking-section-head booking-form-subhead"><span>5 / SEUS DADOS</span><h3>Como podemos identificar sua reserva?</h3><p>Seu WhatsApp será usado para vincular o agendamento ao CRM deste estabelecimento. Nenhuma mensagem é enviada nesta fase.</p></div>
      <div className="booking-field"><label htmlFor="booking-name">Nome completo</label><input id="booking-name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" maxLength={120} required placeholder="Seu nome"/></div>
      <div className="booking-field"><label htmlFor="booking-whatsapp">WhatsApp com DDD</label><input id="booking-whatsapp" type="tel" inputMode="tel" autoComplete="tel" value={whatsapp} onChange={(event) => setWhatsapp(event.target.value)} maxLength={30} required placeholder="(00) 00000-0000"/><small>O número não será exibido publicamente nem usado para localizar cadastros de outras clientes.</small></div>
      <div className="booking-consents">
        <label className="booking-consent required"><input type="checkbox" checked={bookingConsent} onChange={(event) => setBookingConsent(event.target.checked)} required/><span><strong>Tratamento para realizar o agendamento (obrigatório).</strong> Li o aviso de privacidade e autorizo o uso dos dados informados para registrar e administrar esta reserva.</span></label>
        {loyaltyProgram?.active && <label className="booking-consent"><input type="checkbox" checked={loyaltyConsent} onChange={(event) => setLoyaltyConsent(event.target.checked)}/><span><strong>Programa de fidelidade — {loyaltyProgram.name} (opcional).</strong> Quero participar e concordo com o registro da minha adesão e progresso no programa.</span></label>}
        <label className="booking-consent"><input type="checkbox" checked={reminderConsent} onChange={(event) => setReminderConsent(event.target.checked)}/><span><strong>Lembrete do agendamento pelo WhatsApp (opcional).</strong> Autorizo receber somente lembretes sobre este horário. Esta escolha não autoriza ofertas ou mensagens de marketing.</span></label>
        <label className="booking-consent"><input type="checkbox" checked={marketingConsent} onChange={(event) => setMarketingConsent(event.target.checked)}/><span><strong>Novidades e marketing (opcional).</strong> Aceito receber comunicações e ofertas deste estabelecimento pelo WhatsApp. Posso retirar essa autorização depois.</span></label>
      </div>
      {error && <div className="form-alert error" role="alert">{error}</div>}
      <button className="booking-submit" type="submit" disabled={busy || !serviceId || !selectedSlot || !bookingConsent}>{busy ? <><LoaderCircle className="spin" size={17}/> Confirmando...</> : <>Confirmar agendamento <ShieldCheck size={17}/></>}</button>
      <p className="booking-security-note"><ShieldCheck size={14}/> Seus dados são tratados pelo estabelecimento e não aparecem na página pública.</p>
    </form>
  </section>;
}
