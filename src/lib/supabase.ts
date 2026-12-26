import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Tipos mínimos do schema inicial (ver supabase/migrations/).
 * Atualize-os com `supabase gen types typescript` quando o schema crescer.
 */
export interface Database {
  public: {
    Tables: {
      businesses: {
        Row: { id: string; name: string; slug: string; created_by: string; created_at: string; updated_at: string };
        Insert: { id?: string; name: string; slug: string; created_by: string; created_at?: string; updated_at?: string };
        Update: { id?: string; name?: string; slug?: string; created_by?: string; created_at?: string; updated_at?: string };
        Relationships: [];
      };
      profiles: {
        Row: { id: string; full_name: string | null; avatar_url: string | null; created_at: string; updated_at: string };
        Insert: { id: string; full_name?: string | null; avatar_url?: string | null; created_at?: string; updated_at?: string };
        Update: { id?: string; full_name?: string | null; avatar_url?: string | null; created_at?: string; updated_at?: string };
        Relationships: [];
      };
      business_members: {
        Row: { id: string; business_id: string; user_id: string; role: "owner" | "admin" | "member"; created_at: string; updated_at: string };
        Insert: { id?: string; business_id: string; user_id: string; role?: "owner" | "admin" | "member"; created_at?: string; updated_at?: string };
        Update: { id?: string; business_id?: string; user_id?: string; role?: "owner" | "admin" | "member"; created_at?: string; updated_at?: string };
        Relationships: [];
      };
      customers: {
        Row: { id: string; business_id: string; full_name: string; email: string | null; phone: string | null; notes: string | null; communication_consent: boolean; created_at: string; updated_at: string };
        Insert: { id?: string; business_id: string; full_name: string; email?: string | null; phone?: string | null; notes?: string | null; communication_consent?: boolean; created_at?: string; updated_at?: string };
        Update: { id?: string; business_id?: string; full_name?: string; email?: string | null; phone?: string | null; notes?: string | null; communication_consent?: boolean; created_at?: string; updated_at?: string };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

export type ZorviaSupabaseClient = SupabaseClient<Database>;

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

/** Indica se as variáveis públicas do Supabase foram configuradas. */
export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

let client: ZorviaSupabaseClient | null = null;

/** Cria o cliente apenas quando necessário, preservando a landing page pública. */
export function getSupabaseClient(): ZorviaSupabaseClient {
  if (client) return client;

  if (!supabaseUrl || !supabasePublishableKey) {
    throw new Error(
      "Supabase não configurado: defina VITE_SUPABASE_URL e " +
      "VITE_SUPABASE_PUBLISHABLE_KEY em .env.local (consulte docs/SUPABASE-SETUP.md).",
    );
  }

  client = createClient<Database>(supabaseUrl, supabasePublishableKey);
  return client;
}
