import { getSupabaseClient } from "./supabase";
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
export async function callPublicEntryAccess<T>(body:
 | { action: "context"; token: string }
 | { action: "issue" | "revoke"; businessId: string }
): Promise<T> {
 if (!publishableKey) throw new Error("Chave pública do Supabase não configurada.");
 const { data: { session } } = await getSupabaseClient().auth.getSession();
 const response = await fetch("/api/public-entry-access", {
  method: "POST", credentials: "same-origin", cache: "no-store", referrerPolicy: "no-referrer",
  headers: { "Content-Type": "application/json", apikey: publishableKey, ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) },
  body: JSON.stringify(body),
 });
 const data = await response.json().catch(() => ({}));
 if (!response.ok) throw new Error(data?.error || "Não foi possível concluir a solicitação.");
 return data as T;
}
