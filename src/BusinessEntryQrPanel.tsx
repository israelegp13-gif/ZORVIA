import { useEffect, useRef, useState } from "react";
import { Copy, ExternalLink, QrCode, RefreshCw, ShieldCheck } from "lucide-react";
import { callPublicEntryAccess } from "./lib/public-entry-api";
import QRCode from "./lib/qrcode.js";
export default function BusinessEntryQrPanel({businessId}:{businessId:string}) {
 const [url,setUrl]=useState("");
 const qrRef=useRef<HTMLDivElement|null>(null);
 useEffect(()=>{
  if(!url || !qrRef.current) return;
  const target=qrRef.current;
  target.innerHTML="";
  const qr=new QRCode(target,{text:url,width:224,height:224,colorDark:"#171321",colorLight:"#F4F2F8",correctLevel:QRCode.CorrectLevel.M,useSVG:true});
  return ()=>{qr.clear();target.innerHTML="";};
 },[url]);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 async function issue() {
  setBusy(true);setError("");setNotice("");
  try { const result=await callPublicEntryAccess<{url:string}>({action:"issue",businessId});setUrl(result.url);setNotice("Novo link criado. O link anterior foi revogado automaticamente."); }
  catch(e){setError(e instanceof Error?e.message:"Não foi possível gerar o link.");}
  finally{setBusy(false);}
 }
 async function revoke() {
  setBusy(true);setError("");setNotice("");
  try { await callPublicEntryAccess({action:"revoke",businessId});setUrl("");setNotice("Link revogado. O QR anterior não abre mais a página."); }
  catch(e){setError(e instanceof Error?e.message:"Não foi possível revogar o link.");}
  finally{setBusy(false);}
 }
 async function copy() { try{await navigator.clipboard.writeText(url);setNotice("Link copiado.");}catch{setError("Não foi possível copiar automaticamente. Selecione o link.");} }
 return <section className="entry-manager">
  <div className="entry-manager-icon"><QrCode size={20}/></div>
  <div className="entry-manager-copy"><span>ENTRADA PÚBLICA</span><h2>QR Code do estabelecimento</h2><p>Este é o QR único da loja. Ele abre a Vitrine com agendamento e os programas ativos de fidelidade e Laço Digital. Novos programas aparecem no mesmo endereço, sem trocar o QR. O token puro não é armazenado no banco.</p></div>
  {url?<div className="entry-qr-wrap"><div ref={qrRef} className="entry-qr" aria-label="QR Code público do estabelecimento"/><p>Um único acesso para conhecer o espaço, agendar e acessar os programas disponíveis.</p></div>:null}
  {url?<div className="entry-manager-link"><input readOnly value={url} aria-label="Link público do estabelecimento"/><button type="button" onClick={copy} aria-label="Copiar link"><Copy size={16}/></button><a href={url} target="_blank" rel="noreferrer" aria-label="Abrir página pública"><ExternalLink size={16}/></a></div>:null}
  <div className="entry-manager-actions"><button type="button" disabled={busy} onClick={issue}><RefreshCw size={15}/>{busy?"Processando...":url?"Gerar novo QR":"Gerar QR permanente"}</button>{url&&<button type="button" disabled={busy} className="entry-revoke" onClick={revoke}>Revogar link</button>}</div>
  {notice&&<p className="entry-manager-notice"><ShieldCheck size={14}/>{notice}</p>}{error&&<p className="entry-manager-error">{error}</p>}
 </section>;
}
