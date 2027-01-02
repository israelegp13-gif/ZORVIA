import { useEffect, useMemo, useState, type FormEvent } from "react";
import { CalendarDays, CheckCircle2, ChevronLeft, Clock3, LoaderCircle, ShieldCheck, Sparkles, UserRound } from "lucide-react";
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
function formatDateInput(value: string) {
  if (!value) return "";
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", day: "2-digit", month: "long" }).format(new Date(value + "T12:00:00Z"));
}

export default function PublicBookingFlow({ token, services, professionals, timezone, loyaltyProgram, envelopeMode = false, customerGift, friendMode = false, initialServiceId = "" }: {
  token: string; services: Service[]; professionals: Professional[]; timezone: string; loyaltyProgram: LoyaltyProgram; envelopeMode?: boolean; customerGift?: string; friendMode?: boolean; initialServiceId?: string;
}) {
  const today = useMemo(() => dateInZone(timezone || "America/Sao_Paulo"), [timezone]);
  const [step, setStep] = useState(1);
  const [day, setDay] = useState(today);
  const [serviceId, setServiceId] = useState(initialServiceId);
  useEffect(() => { if (initialServiceId) setServiceId(initialServiceId); }, [initialServiceId]);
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
  const selectedService = services.find((service) => service.id === serviceId);
  const selectedProfessional = professionals.find((professional) => professional.id === professionalId);
  const selectedTime = selectedSlot ? timeLabel(selectedSlot, timezone) : "";

  useEffect(() => {
    if (!serviceId || step < 2 || confirmation) { setSlots([]); setSelectedSlot(""); return; }
    let active = true;
    setLoadingSlots(true);
    setError("");
    setSelectedSlot("");
    callPublicEntryAccess<{ slots: { startsAt: string }[] }>({
      action: friendMode ? "friend-availability" : envelopeMode ? "envelope-availability" : "availability",
      token, serviceId, professionalId: professionalId || null, day,
    }).then((result) => { if (active) setSlots(result.slots ?? []); })
      .catch((reason: unknown) => {
        if (active) {
          setSlots([]);
          setError(reason instanceof Error ? reason.message : "Não foi possível consultar os horários. Tente novamente.");
        }
      })
      .finally(() => { if (active) setLoadingSlots(false); });
    return () => { active = false; };
  }, [token, serviceId, professionalId, day, envelopeMode, friendMode, step, confirmation]);

  function continueStep(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (step === 1) {
      if (!serviceId) { setError("Escolha um serviço para continuar."); return; }
      setStep(2);
      return;
    }
    if (step === 2) {
      if (!selectedSlot) { setError("Escolha um horário disponível para continuar."); return; }
      setStep(3);
      return;
    }
  }

  async function submitBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!serviceId || !selectedSlot || !bookingConsent) {
      setError("Confira seus dados e aceite o uso necessário para registrar a reserva.");
      return;
    }
    const digits = whatsapp.replace(/\D/g, "");
    if (![10, 11].includes(digits.length)) {
      setError("Confira o WhatsApp com DDD. Informe 10 ou 11 números.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await callPublicEntryAccess<BookingResult>({
        action: friendMode ? "friend-book" : envelopeMode ? "envelope-book" : "book",
        token, serviceId, professionalId: professionalId || null,
        startsAt: selectedSlot, customerName: name.trim(), whatsapp,
        bookingConsent: true,
        loyaltyConsent: Boolean(loyaltyProgram?.active && loyaltyConsent),
        marketingConsent, reminderConsent, idempotencyKey,
      });
      setConfirmation(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível confirmar. Escolha outro horário ou tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  if (confirmation) {
    const booking = confirmation.booking;
    return <section className="booking-confirmation" aria-live="polite">
      <div className="booking-confirm-icon"><CheckCircle2 size={30} /></div>
      <span className="booking-kicker">{friendMode ? "VALE DA AMIGA UTILIZADO" : envelopeMode ? "MIMO RESERVADO" : "AGENDAMENTO CONFIRMADO"}</span>
      <h2>{friendMode ? "Seu primeiro momento já tem data." : envelopeMode ? "Seu presente tem hora marcada." : "Seu momento já tem data."}</h2>
      <p className="booking-confirm-intro">{friendMode ? "Seu agendamento foi confirmado. A participação na fidelidade depende da autorização opcional que você escolheu." : envelopeMode ? "Seu agendamento foi confirmado e o mimo está reservado para ser entregue após a conclusão e o pagamento do serviço." : "O estabelecimento recebeu seu agendamento. Guarde esta confirmação para consultar os detalhes."}</p>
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
      <button type="button" className="booking-reset" onClick={() => { setConfirmation(null); setStep(1); setSelectedSlot(""); setIdempotencyKey(crypto.randomUUID().replace(/-/g, "")); }}>Voltar à página do estabelecimento</button>
    </section>;
  }

  return <section className="booking-section" id="agendar">
    <div className="booking-section-head">
      <span>{friendMode ? "LAÇO DIGITAL / VALE DA AMIGA" : envelopeMode ? "LAÇO DIGITAL / SEU PRESENTE" : "RESERVA ONLINE"}</span>
      <h2>{friendMode ? "Agende sua primeira visita" : envelopeMode ? "Escolha quando receber seu mimo" : "Vamos encontrar seu horário"}</h2>
      <p>{friendMode ? "Escolha um serviço participante e um horário livre. O vale é individual e pode ser utilizado uma única vez." : envelopeMode ? "Selecione um serviço elegível e um horário real na agenda. Seu mimo fica reservado até a conclusão do atendimento e pagamento." : "São três passos rápidos. Suas escolhas ficam salvas enquanto você avança."}</p>
    </div>

    <div className="booking-progress" aria-label={`Etapa ${step} de 3`}>
      <div className="booking-progress-track"><span style={{ width: `${(step / 3) * 100}%` }}/></div>
      <div className="booking-progress-steps">
        <span className={step >= 1 ? "active" : ""}>1. Serviço</span>
        <span className={step >= 2 ? "active" : ""}>2. Profissional e horário</span>
        <span className={step >= 3 ? "active" : ""}>3. Seus dados</span>
      </div>
    </div>

    <div className="booking-choice-summary" aria-live="polite">
      <div><small>SUA ESCOLHA</small><strong>{selectedService?.name || "Escolha um serviço"}</strong><span>{selectedService ? `${selectedService.durationMinutes} min · ${money(Number(selectedService.price))}` : "O serviço aparecerá aqui."}</span></div>
      <div><small>HORÁRIO</small><strong>{selectedSlot ? selectedTime : "Ainda não escolhido"}</strong><span>{selectedSlot ? `${formatDateInput(day)} · ${selectedProfessional?.name || "Profissional disponível"}` : "Data e horário serão definidos no próximo passo."}</span></div>
    </div>

    <form className="booking-form booking-guided-form" onSubmit={step < 3 ? continueStep : submitBooking} noValidate>
      {step === 1 && <div className="booking-step-panel" aria-labelledby="booking-step-title">
        <div className="booking-step-heading"><span>PASSO 1 DE 3</span><h3 id="booking-step-title">O que você gostaria de fazer?</h3><p>Escolha um serviço para ver os horários disponíveis.</p></div>
        <div className="booking-service-options">
          {services.map((service) => <button type="button" key={service.id} className={serviceId === service.id ? "booking-service-option selected" : "booking-service-option"} aria-pressed={serviceId === service.id} onClick={() => { setServiceId(service.id); setSelectedSlot(""); setError(""); }}>
            <span className="booking-service-option-mark"><Sparkles size={17}/></span>
            <span className="booking-service-option-copy"><strong>{service.name}</strong>{service.description && <small>{service.description}</small>}<small>{service.durationMinutes} min</small></span>
            <strong className="booking-service-price">{money(Number(service.price))}</strong>
          </button>)}
        </div>
        {!services.length && <p className="booking-helper">Este estabelecimento ainda não tem serviços disponíveis para agendamento online.</p>}
      </div>}

      {step === 2 && <div className="booking-step-panel" aria-labelledby="booking-step-title">
        <div className="booking-step-heading"><span>PASSO 2 DE 3</span><h3 id="booking-step-title">Quando você prefere vir?</h3><p>Escolha uma profissional ou deixe que a agenda encontre uma opção disponível.</p></div>
        <div className="booking-field"><label htmlFor="booking-professional">Profissional</label>
          <select id="booking-professional" value={professionalId} onChange={(event) => { setProfessionalId(event.target.value); setSelectedSlot(""); }}>
            <option value="">Sem preferência</option>
            {professionals.map((professional) => <option key={professional.id} value={professional.id}>{professional.name}</option>)}
          </select>
        </div>
        <div className="booking-field"><label htmlFor="booking-day">Data</label><div className="booking-date-input"><CalendarDays size={17}/><input id="booking-day" type="date" min={today} max={dateAfter(today, 60)} value={day} onChange={(event) => { setDay(event.target.value); setSelectedSlot(""); }} required/></div></div>
        <div className="booking-slots-block">
          <div className="booking-slots-heading"><label>Horários disponíveis</label><span>{loadingSlots ? "Consultando agenda..." : serviceId ? `${slots.length} opções` : ""}</span></div>
          {!serviceId ? <p className="booking-helper">Volte e escolha um serviço para consultar a agenda.</p> :
            loadingSlots ? <div className="booking-loading"><LoaderCircle className="spin" size={18}/> Verificando horários livres...</div> :
            slots.length ? <div className="booking-slot-grid">{slots.map((slot) => <button type="button" key={slot.startsAt} className={selectedSlot === slot.startsAt ? "booking-slot selected" : "booking-slot"} aria-pressed={selectedSlot === slot.startsAt} onClick={() => { setSelectedSlot(slot.startsAt); setError(""); }}><Clock3 size={14}/>{timeLabel(slot.startsAt, timezone)}</button>)}</div> :
            <p className="booking-helper">Não encontramos horários livres nesta data. Escolha outro dia ou profissional.</p>}
        </div>
      </div>}

      {step === 3 && <div className="booking-step-panel" aria-labelledby="booking-step-title">
        <div className="booking-step-heading"><span>PASSO 3 DE 3</span><h3 id="booking-step-title">Só falta identificar sua reserva</h3><p>Confira o resumo e informe como o estabelecimento pode localizar seu agendamento.</p></div>
        <div className="booking-field"><label htmlFor="booking-name">Seu nome</label><input id="booking-name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" maxLength={120} required placeholder="Nome completo"/></div>
        <div className="booking-field"><label htmlFor="booking-whatsapp">WhatsApp com DDD</label><input id="booking-whatsapp" type="tel" inputMode="tel" autoComplete="tel" value={whatsapp} onChange={(event) => setWhatsapp(event.target.value)} maxLength={30} required placeholder="(00) 00000-0000"/><small>Usado para identificar sua reserva neste estabelecimento. Não enviamos mensagens automaticamente.</small></div>
        <div className="booking-consents booking-consents-human">
          <div className="booking-consents-heading"><ShieldCheck size={17}/><div><strong>Seus dados e suas escolhas</strong><span>O necessário para reservar é separado das autorizações opcionais.</span></div></div>
          <label className="booking-consent required"><input type="checkbox" checked={bookingConsent} onChange={(event) => setBookingConsent(event.target.checked)}/><span><strong>Para concluir a reserva (obrigatório).</strong> Concordo que o estabelecimento use meus dados para registrar e administrar este agendamento. Consulte o aviso de privacidade para saber mais.</span></label>
          {loyaltyProgram?.active && <label className="booking-consent"><input type="checkbox" checked={loyaltyConsent} onChange={(event) => setLoyaltyConsent(event.target.checked)}/><span><strong>Quero participar da fidelidade (opcional).</strong> Aceito que minhas visitas e carimbos sejam registrados no programa {loyaltyProgram.name}.</span></label>}
          <label className="booking-consent"><input type="checkbox" checked={reminderConsent} onChange={(event) => setReminderConsent(event.target.checked)}/><span><strong>Quero receber um lembrete deste horário (opcional).</strong> Autorizo o envio de lembretes sobre este agendamento pelo WhatsApp.</span></label>
          <label className="booking-consent"><input type="checkbox" checked={marketingConsent} onChange={(event) => setMarketingConsent(event.target.checked)}/><span><strong>Quero receber novidades e ofertas (opcional).</strong> Aceito receber mensagens de divulgação pelo WhatsApp. Posso mudar de ideia depois.</span></label>
        </div>
      </div>}

      {error && <div className="form-alert error booking-step-error" role="alert">{error}</div>}
      <div className="booking-guided-actions">
        {step > 1 && <button type="button" className="booking-back" onClick={() => { setError(""); setStep(step - 1); }}><ChevronLeft size={16}/> Voltar</button>}
        <span>{step === 3 ? "Revise antes de confirmar." : "Você pode voltar e alterar suas escolhas."}</span>
      </div>
      <div className="booking-sticky-action">
        <button className="booking-submit" type="submit" disabled={step === 1 ? !serviceId : step === 2 ? (!selectedSlot || loadingSlots) : busy || !name.trim() || !whatsapp.trim() || !bookingConsent}>
          {step === 3 ? (busy ? <><LoaderCircle className="spin" size={17}/> Confirmando...</> : <>Confirmar agendamento <ShieldCheck size={17}/></>) : <>Continuar <span aria-hidden="true">→</span></>}
        </button>
      </div>
      <p className="booking-security-note"><ShieldCheck size={14}/> Seus dados ficam restritos a este estabelecimento e não aparecem na página pública.</p>
    </form>
  </section>;
}
