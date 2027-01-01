import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { ImagePlus, Save, Trash2, Copy, ExternalLink, ShieldCheck, LoaderCircle, Star } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseClient } from "./lib/supabase";
import { callPublicEntryAccess } from "./lib/public-entry-api";

type ProfileForm = { specialty: string; bio: string; phone: string; whatsapp: string; address_line: string; city: string; state: string; logo_url: string; cover_url: string };
type ServiceRow = { id: string; name: string; photo_url: string | null };
type PortfolioRow = { id: string; image_url: string; caption: string; sort_order: number };
type CompletedAppointment = { id: string; service_name_snapshot: string; starts_at: string };

const emptyProfile: ProfileForm = { specialty: "", bio: "", phone: "", whatsapp: "", address_line: "", city: "", state: "", logo_url: "", cover_url: "" };
const maxImageBytes = 8 * 1024 * 1024;
const acceptedTypes = ["image/jpeg", "image/png", "image/webp"];

export default function BusinessShowcasePanel({ businessId }: { businessId: string }) {
  const [profile, setProfile] = useState<ProfileForm>(emptyProfile);
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [portfolio, setPortfolio] = useState<PortfolioRow[]>([]);
  const [appointments, setAppointments] = useState<CompletedAppointment[]>([]);
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [reviewLink, setReviewLink] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      const db = getSupabaseClient() as unknown as SupabaseClient;
      const [businessResult, profileResult, serviceResult, portfolioResult, appointmentResult] = await Promise.all([
        db.from("businesses").select("phone,whatsapp,address_line,city,state,logo_url,cover_url,segment").eq("id", businessId).maybeSingle(),
        db.from("business_public_profiles").select("specialty,bio,is_verified").eq("business_id", businessId).maybeSingle(),
        db.from("services").select("id,name,photo_url").eq("business_id", businessId).eq("is_active", true).order("name"),
        db.from("business_portfolio_items").select("id,image_url,caption,sort_order").eq("business_id", businessId).order("sort_order").order("created_at", { ascending: false }),
        db.from("appointments").select("id,service_name_snapshot,starts_at").eq("business_id", businessId).eq("status", "completed").order("starts_at", { ascending: false }).limit(12),
      ]);
      if (businessResult.error || profileResult.error || serviceResult.error || portfolioResult.error || appointmentResult.error) throw businessResult.error || profileResult.error || serviceResult.error || portfolioResult.error || appointmentResult.error;
      if (!active) return;
      const b = (businessResult.data ?? {}) as Record<string, string | null>;
      const p = (profileResult.data ?? {}) as Record<string, string | null>;
      setProfile({
        specialty: p.specialty ?? b.segment ?? "",
        bio: p.bio ?? "",
        phone: b.phone ?? "",
        whatsapp: b.whatsapp ?? "",
        address_line: b.address_line ?? "",
        city: b.city ?? "",
        state: b.state ?? "",
        logo_url: b.logo_url ?? "",
        cover_url: b.cover_url ?? "",
      });
      setServices(serviceResult.data ?? []);
      setPortfolio(portfolioResult.data ?? []);
      setAppointments(appointmentResult.data ?? []);
    }
    void load().catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Não foi possível carregar a vitrine."); });
    return () => { active = false; };
  }, [businessId]);

  function change(field: keyof ProfileForm, value: string) {
    setProfile((current) => ({ ...current, [field]: value }));
  }

  async function uploadImage(file: File, label: string): Promise<string> {
    if (!acceptedTypes.includes(file.type)) throw new Error("Use uma imagem JPG, PNG ou WebP.");
    if (file.size > maxImageBytes) throw new Error("A imagem deve ter no máximo 8 MB.");
    await callPublicEntryAccess({ action: "media-init", businessId });
    const db = getSupabaseClient();
    const extension = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
    const path = businessId + "/" + crypto.randomUUID() + "." + extension;
    const { error: uploadError } = await db.storage.from("business-media").upload(path, file, { contentType: file.type, cacheControl: "31536000", upsert: false });
    if (uploadError) throw uploadError;
    const { data } = db.storage.from("business-media").getPublicUrl(path);
    setNotice(label + " enviado com segurança.");
    return data.publicUrl;
  }

  async function handleImage(event: ChangeEvent<HTMLInputElement>, field: "logo_url" | "cover_url") {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploading(field); setError(""); setNotice("");
    try { change(field, await uploadImage(file, field === "logo_url" ? "Logo" : "Capa")); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível enviar a imagem."); }
    finally { setUploading(""); }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const db = getSupabaseClient() as unknown as SupabaseClient;
      const { error: businessError } = await db.from("businesses").update({
        phone: profile.phone.trim() || null, whatsapp: profile.whatsapp.trim() || null,
        address_line: profile.address_line.trim() || null, city: profile.city.trim() || null,
        state: profile.state.trim().toUpperCase() || null, logo_url: profile.logo_url || null,
        cover_url: profile.cover_url || null,
      }).eq("id", businessId);
      if (businessError) throw businessError;
      const { error: profileError } = await db.from("business_public_profiles").upsert({
        business_id: businessId, specialty: profile.specialty.trim(), bio: profile.bio.trim(), updated_at: new Date().toISOString(),
      }, { onConflict: "business_id" });
      if (profileError) throw profileError;
      setNotice("Vitrine atualizada.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível salvar a vitrine."); }
    finally { setBusy(false); }
  }

  async function servicePhoto(service: ServiceRow, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = "";
    if (!file) return;
    setUploading(service.id); setError(""); setNotice("");
    try {
      const url = await uploadImage(file, "Foto do serviço");
      const db = getSupabaseClient() as unknown as SupabaseClient;
      const { error: updateError } = await db.from("services").update({ photo_url: url }).eq("id", service.id).eq("business_id", businessId);
      if (updateError) throw updateError;
      setServices((current) => current.map((item) => item.id === service.id ? { ...item, photo_url: url } : item));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível atualizar a foto do serviço."); }
    finally { setUploading(""); }
  }

  async function addPortfolio(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = document.getElementById("showcase-portfolio-file") as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) { setError("Escolha uma imagem para o portfólio."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      const url = await uploadImage(file, "Imagem do portfólio");
      const db = getSupabaseClient() as unknown as SupabaseClient;
      const { data, error: insertError } = await db.from("business_portfolio_items").insert({ business_id: businessId, image_url: url, caption: caption.trim(), sort_order: portfolio.length }).select("id,image_url,caption,sort_order").single();
      if (insertError) throw insertError;
      setPortfolio((current) => [...current, data]);
      setCaption("");
      if (input) input.value = "";
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível adicionar ao portfólio."); }
    finally { setBusy(false); }
  }

  async function updatePortfolioCaption(id: string, nextCaption: string) {
    const db = getSupabaseClient() as unknown as SupabaseClient;
    const { error: updateError } = await db.from("business_portfolio_items").update({ caption: nextCaption.trim() }).eq("id", id).eq("business_id", businessId);
    if (updateError) setError(updateError.message);
    else setNotice("Legenda atualizada.");
  }

  async function removePortfolio(id: string) {
    setError(""); setNotice("");
    const db = getSupabaseClient() as unknown as SupabaseClient;
    const { error: deleteError } = await db.from("business_portfolio_items").delete().eq("id", id).eq("business_id", businessId);
    if (deleteError) { setError(deleteError.message); return; }
    setPortfolio((current) => current.filter((item) => item.id !== id));
    setNotice("Imagem removida da vitrine.");
  }

  async function inviteReview(appointmentId: string) {
    setUploading(appointmentId); setError(""); setNotice(""); setReviewLink("");
    try {
      const result = await callPublicEntryAccess<{ url: string }>({ action: "review-issue", businessId, appointmentId });
      setReviewLink(result.url);
      setNotice("Convite criado para um atendimento concluído. Envie o link à cliente.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível gerar o convite."); }
    finally { setUploading(""); }
  }

  return <section className="showcase-manager">
    <div className="showcase-manager-heading"><span>VITRINE PÚBLICA</span><h2>Seu espaço, sua identidade.</h2><p>Edite o que as clientes veem ao abrir seu QR Code. Fotos aceitas: JPG, PNG ou WebP, até 8 MB.</p></div>
    {error && <p className="showcase-feedback error" role="alert">{error}</p>}
    {notice && <p className="showcase-feedback success" role="status">{notice}</p>}
    <form className="showcase-form" onSubmit={save}>
      <div className="showcase-image-fields">
        <label className="showcase-cover" style={profile.cover_url ? { backgroundImage: "linear-gradient(90deg,rgba(23,19,33,.2),rgba(23,19,33,.1)),url(" + JSON.stringify(profile.cover_url) + ")" } : undefined}>
          <ImagePlus size={18}/><span>{uploading === "cover_url" ? "Enviando capa..." : "Alterar capa"}</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => void handleImage(event, "cover_url")} disabled={Boolean(uploading)}/>
        </label>
        <label className="showcase-logo-upload">{profile.logo_url ? <img src={profile.logo_url} alt="Logo atual"/> : <ImagePlus size={22}/>}<span>{uploading === "logo_url" ? "Enviando..." : "Logo / avatar"}</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => void handleImage(event, "logo_url")} disabled={Boolean(uploading)}/></label>
      </div>
      <div className="showcase-fields">
        <label>Especialidade<input value={profile.specialty} onChange={(event) => change("specialty", event.target.value)} maxLength={100} placeholder="Ex.: Nail designer, estética facial"/></label>
        <label>Bio<textarea value={profile.bio} onChange={(event) => change("bio", event.target.value)} maxLength={1200} rows={4} placeholder="Conte o que torna seu espaço especial."/></label>
        <div className="showcase-fields-grid">
          <label>Telefone<input value={profile.phone} onChange={(event) => change("phone", event.target.value)} maxLength={30}/></label>
          <label>WhatsApp<input value={profile.whatsapp} onChange={(event) => change("whatsapp", event.target.value)} maxLength={30}/></label>
          <label>Endereço<input value={profile.address_line} onChange={(event) => change("address_line", event.target.value)} maxLength={180}/></label>
          <label>Cidade<input value={profile.city} onChange={(event) => change("city", event.target.value)} maxLength={100}/></label>
          <label>Estado (UF)<input value={profile.state} onChange={(event) => change("state", event.target.value)} maxLength={2}/></label>
        </div>
      </div>
      <p className="showcase-verified-note"><ShieldCheck size={16}/> O selo de verificação é concedido pela plataforma após validação. Não pode ser ativado pelo estabelecimento.</p>
      <button className="showcase-save" type="submit" disabled={busy || Boolean(uploading)}>{busy ? <LoaderCircle className="spin" size={16}/> : <Save size={16}/>} Salvar vitrine</button>
    </form>
    <div className="showcase-subpanel"><div><span>PORTFÓLIO</span><h3>Trabalhos e resultados</h3><p>Publique somente imagens autorizadas pelo estabelecimento e pelas pessoas retratadas.</p></div>
      <form className="showcase-portfolio-form" onSubmit={addPortfolio}><input id="showcase-portfolio-file" type="file" accept="image/jpeg,image/png,image/webp" required/><input value={caption} onChange={(event) => setCaption(event.target.value)} placeholder="Legenda opcional" maxLength={180}/><button type="submit" disabled={busy || Boolean(uploading)}>Adicionar foto</button></form>
      <div className="showcase-portfolio-grid">{portfolio.map((item) => <article key={item.id}><img src={item.image_url} alt={item.caption || "Trabalho do portfólio"}/><input aria-label="Legenda da imagem" value={item.caption} placeholder="Adicionar legenda" maxLength={180} onChange={(event) => setPortfolio((current) => current.map((entry) => entry.id === item.id ? { ...entry, caption: event.target.value } : entry))} onBlur={(event) => void updatePortfolioCaption(item.id, event.target.value)}/><button type="button" onClick={() => void removePortfolio(item.id)} aria-label="Remover imagem"><Trash2 size={15}/></button></article>)}</div>
      {!portfolio.length && <p className="showcase-empty">Seu portfólio ainda não tem imagens.</p>}
    </div>
    <div className="showcase-subpanel"><div><span>FOTOS DOS SERVIÇOS</span><h3>Mostre cada experiência</h3></div>
      <div className="showcase-service-photos">{services.map((service) => <label key={service.id}>{service.photo_url ? <img src={service.photo_url} alt=""/> : <span className="showcase-service-placeholder"><ImagePlus size={18}/></span>}<strong>{service.name}</strong><small>{uploading === service.id ? "Enviando..." : "Adicionar / trocar foto"}</small><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => void servicePhoto(service, event)} disabled={Boolean(uploading)}/></label>)}</div>
    </div>
    <div className="showcase-subpanel"><div><span>AVALIAÇÕES VERIFICADAS</span><h3>Convide após o atendimento</h3><p>O link só pode ser criado para atendimentos concluídos e não estornados. Cada atendimento aceita uma avaliação.</p></div>
      <div className="showcase-review-invites">{appointments.map((appointment) => <article key={appointment.id}><div><strong>{appointment.service_name_snapshot}</strong><small>{new Date(appointment.starts_at).toLocaleDateString("pt-BR")}</small></div><button type="button" onClick={() => void inviteReview(appointment.id)} disabled={Boolean(uploading)}>{uploading === appointment.id ? <LoaderCircle className="spin" size={14}/> : <Star size={14}/>} Gerar convite</button></article>)}</div>
      {!appointments.length && <p className="showcase-empty">Os convites aparecerão após os primeiros atendimentos concluídos.</p>}
      {reviewLink && <div className="showcase-review-link"><input readOnly value={reviewLink}/><button type="button" onClick={() => void navigator.clipboard.writeText(reviewLink)}><Copy size={15}/> Copiar</button><a href={reviewLink} target="_blank" rel="noreferrer"><ExternalLink size={15}/> Abrir</a></div>}
    </div>
  </section>;
}
