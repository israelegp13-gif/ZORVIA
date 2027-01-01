import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, LoaderCircle, ShieldCheck, Star } from "lucide-react";
import { callPublicEntryAccess } from "./lib/public-entry-api";
import "./public-entry.css";

type ReviewContext = { businessName: string; logoUrl: string | null; serviceName: string; expiresAt: string };
export default function PublicReviewPage({ token }: { token: string }) {
  const [context, setContext] = useState<ReviewContext | null>(null);
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    callPublicEntryAccess<ReviewContext>({ action: "review-context", token })
      .then((data) => { if (active) setContext(data); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Este convite não está disponível."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (rating < 1) return;
    setBusy(true); setError("");
    try {
      await callPublicEntryAccess({ action: "review-submit", token, rating, body: body.trim() });
      setSubmitted(true);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível registrar sua avaliação."); }
    finally { setBusy(false); }
  }

  if (loading) return <main className="entry-state"><LoaderCircle className="spin" size={25}/><span>Validando seu convite...</span></main>;
  if (submitted) return <main className="public-review-page"><section className="public-review-card"><span className="public-review-success"><CheckCircle2 size={30}/></span><span className="entry-kicker">AVALIAÇÃO REGISTRADA</span><h1>Obrigada por compartilhar sua experiência.</h1><p>Sua avaliação foi vinculada a um atendimento concluído e será exibida na vitrine deste estabelecimento.</p><a href="/">Conheça a ZORVIA</a></section></main>;
  if (!context) return <main className="entry-state"><section className="entry-error"><ShieldCheck size={28}/><h1>Convite indisponível</h1><p>{error || "Este link expirou ou já foi utilizado."}</p></section></main>;

  return <main className="public-review-page"><section className="public-review-card">
    <a className="entry-brand" href="/">ZORVIA<span>.</span></a>
    {context.logoUrl ? <img className="public-review-logo" src={context.logoUrl} alt=""/> : <span className="public-review-logo-fallback"><Star size={20}/></span>}
    <span className="entry-kicker">AVALIAÇÃO PÓS-ATENDIMENTO</span>
    <h1>{context.businessName}</h1>
    <p>Como foi sua experiência com <strong>{context.serviceName}</strong>?</p>
    <form onSubmit={submit}>
      <div className="public-review-stars" role="group" aria-label="Sua nota">
        {[1,2,3,4,5].map((value) => <button key={value} type="button" aria-label={value + (value === 1 ? " estrela" : " estrelas")} aria-pressed={rating === value} className={rating >= value ? "selected" : ""} onClick={() => setRating(value)}><Star size={30} fill={rating >= value ? "currentColor" : "none"}/></button>)}
      </div>
      <label>Conte um pouco mais (opcional)<textarea value={body} onChange={(event) => setBody(event.target.value)} maxLength={1000} rows={4} placeholder="O que você mais gostou?"/></label>
      {error && <p className="showcase-feedback error" role="alert">{error}</p>}
      <button className="showcase-save" type="submit" disabled={busy || rating < 1}>{busy ? <LoaderCircle className="spin" size={16}/> : <ShieldCheck size={16}/>} Enviar avaliação</button>
      <small>Este convite é individual, vinculado a um atendimento concluído e pode ser usado uma única vez.</small>
    </form>
  </section></main>;
}
