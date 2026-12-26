import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export interface Database {
  public: {
    Tables: {
      businesses: {
        Row: { id: string; name: string; slug: string; created_by: string; segment: string | null; onboarding_step: number; created_at: string; updated_at: string };
        Insert: { id?: string; name: string; slug: string; created_by: string; segment?: string | null; onboarding_step?: number; created_at?: string; updated_at?: string };
        Update: { id?: string; name?: string; slug?: string; created_by?: string; segment?: string | null; onboarding_step?: number; created_at?: string; updated_at?: string };
        Relationships: [];
      };
      profiles: {
        Row: { id: string; full_name: string | null; avatar_url: string | null; created_at: string; updated_at: string };
        Insert: { id: string; full_name?: string | null; avatar_url?: string | null; created_at?: string; updated_at?: string };
        Update: { id?: string; full_name?: string | null; avatar_url?: string | null; created_at?: string; updated_at?: string };
        Relationships: [];
      };
      business_members: {
        Row: { id: string; business_id: string; user_id: string; role: "owner" | "admin" | "manager" | "professional" | "attendant" | "member"; created_at: string; updated_at: string };
        Insert: { id?: string; business_id: string; user_id: string; role?: "owner" | "admin" | "manager" | "professional" | "attendant" | "member"; created_at?: string; updated_at?: string };
        Update: { id?: string; business_id?: string; user_id?: string; role?: "owner" | "admin" | "manager" | "professional" | "attendant" | "member"; created_at?: string; updated_at?: string };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      create_business_with_owner: {
        Args: { p_name: string; p_slug: string; p_segment?: string | null };
        Returns: string;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

export type ZorviaSupabaseClient = SupabaseClient<Database>;

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

let client: ZorviaSupabaseClient | null = null;

export function getSupabaseClient(): ZorviaSupabaseClient {
  if (client) return client;
  if (!supabaseUrl || !supabasePublishableKey) {
    throw new Error("Supabase não configurado: defina VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY em .env.local (consulte docs/SUPABASE-SETUP.md).");
  }
  client = createClient<Database>(supabaseUrl, supabasePublishableKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  return client;
}
