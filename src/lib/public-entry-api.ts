import { getSupabaseClient } from "./supabase";
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
type PublicEntryAction =
  | { action: "context" | "envelope-context" | "friend-context" | "friend-issue"; token: string }
  | { action: "issue" | "revoke" | "media-init"; businessId: string }\n  | { action: "review-issue"; businessId: string; appointmentId: string }\n  | { action: "review-context"; token: string }\n  | { action: "review-submit"; token: string; rating: number; body: string }
  | { action: "availability" | "envelope-availability" | "friend-availability"; token: string; serviceId: string; professionalId: string | null; day: string }
  | { action: "book" | "envelope-book" | "friend-book"; token: string; serviceId: string; professionalId: string | null; startsAt: string; customerName: string; whatsapp: string; bookingConsent: true; loyaltyConsent: boolean; marketingConsent: boolean; reminderConsent: boolean; idempotencyKey: string }
  | { action: "queue"; token: string; serviceId: string; professionalId: string | null; customerName: string; whatsapp: string; queueConsent: true; idempotencyKey: string };
export async function callPublicEntryAccess<T>(body: PublicEntryAction): Promise<T> {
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
