import { getSupabaseClient } from "./supabase";

const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

export async function callLoyaltyCardAccess<T>(
  body: { action: "view"; token: string } | { action: "issue" | "revoke"; businessId: string; membershipId: string },
): Promise<T> {
  if (!publishableKey) throw new Error("Chave pública do Supabase não configurada.");
  const { data: { session } } = await getSupabaseClient().auth.getSession();
  const response = await fetch("/api/loyalty-card-access", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: publishableKey,
      ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
    },
    body: JSON.stringify(body),
    cache: "no-store",
    credentials: "same-origin",
    referrerPolicy: "no-referrer",
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || "Não foi possível concluir a solicitação.");
  return data as T;
}
