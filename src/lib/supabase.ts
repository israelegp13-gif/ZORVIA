import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export interface Database {
  public: {
    Tables: {
      subscription_plans: {
        Row: { code: "essencial" | "profissional" | "premium"; name: string; amount_cents: number; currency: "BRL"; billing_interval: "month"; trial_days: number; features: Record<string, boolean>; is_active: boolean; sort_order: number; created_at: string; updated_at: string };
        Insert: { code: "essencial" | "profissional" | "premium"; name: string; amount_cents: number; features: Record<string, boolean>; currency?: "BRL"; billing_interval?: "month"; trial_days?: number; is_active?: boolean; sort_order?: number };
        Update: { name?: string; amount_cents?: number; features?: Record<string, boolean>; is_active?: boolean; sort_order?: number };
        Relationships: [];
      };
      business_subscriptions: {
        Row: { id: string; business_id: string; plan_code: "essencial" | "profissional" | "premium"; status: "trial" | "active" | "past_due" | "canceled"; amount_cents: number; currency: "BRL"; billing_interval: "month"; trial_started_at: string | null; trial_ends_at: string | null; current_period_starts_at: string; current_period_ends_at: string; past_due_since: string | null; grace_period_days: number; canceled_at: string | null; cancel_at_period_end: boolean; cancellation_scheduled_at: string | null; pending_plan_code: "essencial" | "profissional" | "premium" | null; pending_plan_effective_at: string | null; provider: "asaas" | "mercadopago" | "stripe" | null; provider_customer_id: string | null; provider_subscription_id: string | null; created_by: string; created_at: string; updated_at: string };
        Insert: { business_id: string; plan_code: "essencial" | "profissional" | "premium"; status?: "trial" | "active" | "past_due" | "canceled"; amount_cents: number; created_by: string; grace_period_days?: number; cancel_at_period_end?: boolean; cancellation_scheduled_at?: string | null; pending_plan_code?: "essencial" | "profissional" | "premium" | null; pending_plan_effective_at?: string | null };
        Update: { status?: "trial" | "active" | "past_due" | "canceled"; grace_period_days?: number; cancel_at_period_end?: boolean; cancellation_scheduled_at?: string | null; pending_plan_code?: "essencial" | "profissional" | "premium" | null; pending_plan_effective_at?: string | null; provider?: "asaas" | "mercadopago" | "stripe" | null; provider_customer_id?: string | null; provider_subscription_id?: string | null };
        Relationships: [];
      };
      billing_checkout_sessions: {
        Row: { id: string; business_id: string; created_by: string; plan_code: "essencial" | "profissional" | "premium"; provider: "asaas"; payment_method: "credit_card" | "boleto_pix"; status: "creating" | "pending" | "paid" | "canceled" | "expired" | "failed"; amount_cents: number; external_reference: string; provider_checkout_id: string | null; provider_customer_id: string | null; provider_subscription_id: string | null; provider_payment_id: string | null; checkout_url: string | null; expires_at: string | null; error_code: string | null; created_at: string; updated_at: string };
        Insert: { business_id: string; created_by: string; plan_code: "essencial" | "profissional" | "premium"; payment_method: "credit_card" | "boleto_pix"; amount_cents: number; external_reference: string };
        Update: { status?: "creating" | "pending" | "paid" | "canceled" | "expired" | "failed"; provider_checkout_id?: string | null; provider_customer_id?: string | null; provider_subscription_id?: string | null; provider_payment_id?: string | null; checkout_url?: string | null; expires_at?: string | null; error_code?: string | null };
        Relationships: [];
      };
      businesses: {
        Row: { id: string; name: string; slug: string; created_by: string; segment: string | null; timezone: string; onboarding_step: number; onboarding_completed_at: string | null; created_at: string; updated_at: string };
        Insert: { id?: string; name: string; slug: string; created_by: string; segment?: string | null; onboarding_step?: number; onboarding_completed_at?: string | null; created_at?: string; updated_at?: string };
        Update: { id?: string; name?: string; slug?: string; created_by?: string; segment?: string | null; onboarding_step?: number; onboarding_completed_at?: string | null; created_at?: string; updated_at?: string };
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
      customers: {
        Row: { id: string; business_id: string; full_name: string; email: string | null; phone: string | null; notes: string | null; communication_consent: boolean; created_at: string; updated_at: string };
        Insert: { id?: string; business_id: string; full_name: string; email?: string | null; phone?: string | null; notes?: string | null; communication_consent?: boolean; created_at?: string; updated_at?: string };
        Update: { id?: string; business_id?: string; full_name?: string; email?: string | null; phone?: string | null; notes?: string | null; communication_consent?: boolean; created_at?: string; updated_at?: string };
        Relationships: [];
      };
      services: {
        Row: { id: string; business_id: string; name: string; description: string | null; duration_minutes: number; price: number; is_active: boolean; created_at: string; updated_at: string };
        Insert: { id?: string; business_id: string; name: string; description?: string | null; duration_minutes?: number; price?: number; is_active?: boolean; created_at?: string; updated_at?: string };
        Update: { id?: string; business_id?: string; name?: string; description?: string | null; duration_minutes?: number; price?: number; is_active?: boolean; created_at?: string; updated_at?: string };
        Relationships: [];
      };
      professionals: {
        Row: { id: string; business_id: string; user_id: string | null; display_name: string; email: string | null; phone: string | null; is_active: boolean; created_at: string; updated_at: string };
        Insert: { id?: string; business_id: string; user_id?: string | null; display_name: string; email?: string | null; phone?: string | null; is_active?: boolean; created_at?: string; updated_at?: string };
        Update: { id?: string; business_id?: string; user_id?: string | null; display_name?: string; email?: string | null; phone?: string | null; is_active?: boolean; created_at?: string; updated_at?: string };
        Relationships: [];
      };
      loyalty_programs: {
        Row: { id: string; business_id: string; name: string; description: string | null; status: "draft" | "active" | "paused" | "ended"; stamps_required: number; reward_title: string; reward_description: string | null; validity_days: number | null; created_by: string; activated_at: string | null; created_at: string; updated_at: string };
        Insert: { id?: string; business_id: string; name: string; description?: string | null; status?: "draft" | "active" | "paused" | "ended"; stamps_required?: number; reward_title: string; reward_description?: string | null; validity_days?: number | null; created_by: string; activated_at?: string | null; created_at?: string; updated_at?: string };
        Update: { id?: string; business_id?: string; name?: string; description?: string | null; status?: "draft" | "active" | "paused" | "ended"; stamps_required?: number; reward_title?: string; reward_description?: string | null; validity_days?: number | null; created_by?: string; activated_at?: string | null; created_at?: string; updated_at?: string };
        Relationships: [];
      };
      loyalty_memberships: {
        Row: { id: string; business_id: string; program_id: string; customer_id: string; status: "active" | "withdrawn"; joined_at: string; consented_at: string; consent_method: string; withdrawn_at: string | null; created_at: string; updated_at: string };
        Insert: { id?: string; business_id: string; program_id: string; customer_id: string; status?: "active" | "withdrawn"; joined_at?: string; consented_at?: string; consent_method: string; withdrawn_at?: string | null; created_at?: string; updated_at?: string };
        Update: { id?: string; business_id?: string; program_id?: string; customer_id?: string; status?: "active" | "withdrawn"; joined_at?: string; consented_at?: string; consent_method?: string; withdrawn_at?: string | null; created_at?: string; updated_at?: string };
        Relationships: [];
      };
      loyalty_rewards: {
        Row: { id: string; business_id: string; program_id: string; membership_id: string; cycle_number: number; title_snapshot: string; description_snapshot: string | null; status: "available" | "redeemed" | "expired" | "revoked"; issued_at: string; expires_at: string | null; created_at: string };
        Insert: { id?: string; business_id: string; program_id: string; membership_id: string; cycle_number: number; title_snapshot: string; description_snapshot?: string | null; status?: "available" | "redeemed" | "expired" | "revoked"; issued_at?: string; expires_at?: string | null; created_at?: string };
        Update: { id?: string; business_id?: string; program_id?: string; membership_id?: string; cycle_number?: number; title_snapshot?: string; description_snapshot?: string | null; status?: "available" | "redeemed" | "expired" | "revoked"; issued_at?: string; expires_at?: string | null; created_at?: string };
        Relationships: [];
      };
      loyalty_ledger: {
        Row: { id: string; business_id: string; program_id: string; membership_id: string; customer_id: string; event_type: string; quantity: number; source_visit_id: string | null; reverses_entry_id: string | null; reward_id: string | null; idempotency_key: string | null; metadata: Record<string, unknown>; created_by: string; created_at: string };
        Insert: { id?: string; business_id: string; program_id: string; membership_id: string; customer_id: string; event_type: string; quantity?: number; source_visit_id?: string | null; reverses_entry_id?: string | null; reward_id?: string | null; idempotency_key?: string | null; metadata?: Record<string, unknown>; created_by: string; created_at?: string };
        Update: { id?: string; business_id?: string; program_id?: string; membership_id?: string; customer_id?: string; event_type?: string; quantity?: number; source_visit_id?: string | null; reverses_entry_id?: string | null; reward_id?: string | null; idempotency_key?: string | null; metadata?: Record<string, unknown>; created_by?: string; created_at?: string };
        Relationships: [];
      };
      customer_visits: {
        Row: { id: string; business_id: string; customer_id: string; service_name: string; professional_name: string | null; occurred_at: string; amount: number | null; notes: string | null; created_by: string; created_at: string; updated_at: string; reversed_at: string | null; reversed_by: string | null; reversal_reason: string | null; source_appointment_id: string | null; payment_status: "pending" | "paid"; paid_at: string | null };
        Insert: { id?: string; business_id: string; customer_id: string; service_name: string; professional_name?: string | null; occurred_at?: string; amount?: number | null; notes?: string | null; created_by: string; created_at?: string; updated_at?: string; reversed_at?: string | null; reversed_by?: string | null; reversal_reason?: string | null; source_appointment_id?: string | null; payment_status?: "pending" | "paid"; paid_at?: string | null };
        Update: { id?: string; business_id?: string; customer_id?: string; service_name?: string; professional_name?: string | null; occurred_at?: string; amount?: number | null; notes?: string | null; created_by?: string; created_at?: string; updated_at?: string; reversed_at?: string | null; reversed_by?: string | null; reversal_reason?: string | null; source_appointment_id?: string | null; payment_status?: "pending" | "paid"; paid_at?: string | null };
        Relationships: [];
      };
      business_hours: {
        Row: { id: string; business_id: string; day_of_week: number; opens_at: string | null; closes_at: string | null; is_closed: boolean; created_at: string; updated_at: string };
        Insert: { id?: string; business_id: string; day_of_week: number; opens_at?: string | null; closes_at?: string | null; is_closed?: boolean; created_at?: string; updated_at?: string };
        Update: { id?: string; business_id?: string; day_of_week?: number; opens_at?: string | null; closes_at?: string | null; is_closed?: boolean; created_at?: string; updated_at?: string };
        Relationships: [];
      };
      professional_business_hours: {
        Row: { id: string; business_id: string; professional_id: string; day_of_week: number; opens_at: string | null; closes_at: string | null; is_closed: boolean; created_at: string; updated_at: string };
        Insert: { id?: string; business_id: string; professional_id: string; day_of_week: number; opens_at?: string | null; closes_at?: string | null; is_closed?: boolean; created_at?: string; updated_at?: string };
        Update: { id?: string; business_id?: string; professional_id?: string; day_of_week?: number; opens_at?: string | null; closes_at?: string | null; is_closed?: boolean; created_at?: string; updated_at?: string };
        Relationships: [];
      };
      appointments: {
        Row: { id: string; business_id: string; customer_id: string; service_id: string; professional_id: string; starts_at: string; ends_at: string; status: "confirmed" | "checked_in" | "completed" | "cancelled" | "no_show"; source: "public_qr" | "staff" | "walk_in"; service_name_snapshot: string; duration_minutes_snapshot: number; price_snapshot: number; professional_name_snapshot: string; customer_notes: string | null; created_at: string; updated_at: string; cancelled_at: string | null; cancelled_by: string | null; cancellation_reason: string | null; public_reference?: string; public_idempotency_key?: string | null; whatsapp_reminder_consent_at: string | null; whatsapp_reminder_consent_version: string | null };
        Insert: { id?: string; business_id: string; customer_id: string; service_id: string; professional_id: string; starts_at: string; ends_at: string; status?: "confirmed" | "checked_in" | "completed" | "cancelled" | "no_show"; source?: "public_qr" | "staff" | "walk_in"; service_name_snapshot: string; duration_minutes_snapshot: number; price_snapshot?: number; professional_name_snapshot: string; customer_notes?: string | null; created_at?: string; updated_at?: string; cancelled_at?: string | null; cancelled_by?: string | null; cancellation_reason?: string | null; public_reference?: string; public_idempotency_key?: string | null; whatsapp_reminder_consent_at?: string | null; whatsapp_reminder_consent_version?: string | null };
        Update: { id?: string; business_id?: string; customer_id?: string; service_id?: string; professional_id?: string; starts_at?: string; ends_at?: string; status?: "confirmed" | "checked_in" | "completed" | "cancelled" | "no_show"; source?: "public_qr" | "staff" | "walk_in"; service_name_snapshot?: string; duration_minutes_snapshot?: number; price_snapshot?: number; professional_name_snapshot?: string; customer_notes?: string | null; created_at?: string; updated_at?: string; cancelled_at?: string | null; cancelled_by?: string | null; cancellation_reason?: string | null; public_reference?: string; public_idempotency_key?: string | null; whatsapp_reminder_consent_at?: string | null; whatsapp_reminder_consent_version?: string | null };
        Relationships: [];
      };
      calendar_reservations: {
        Row: { id: string; business_id: string; professional_id: string; appointment_id: string | null; reservation_type: "appointment" | "block"; starts_at: string; ends_at: string; status: "active" | "released"; block_reason: string | null; created_by: string | null; created_at: string };
        Insert: { id?: string; business_id: string; professional_id: string; appointment_id?: string | null; reservation_type: "appointment" | "block"; starts_at: string; ends_at: string; status?: "active" | "released"; block_reason?: string | null; created_by?: string | null; created_at?: string };
        Update: { id?: string; business_id?: string; professional_id?: string; appointment_id?: string | null; reservation_type?: "appointment" | "block"; starts_at?: string; ends_at?: string; status?: "active" | "released"; block_reason?: string | null; created_by?: string | null; created_at?: string };
        Relationships: [];
      };
      walk_in_queue: {
        Row: { id: string; business_id: string; customer_id: string; service_id: string; preferred_professional_id: string | null; assigned_professional_id: string | null; status: "waiting_validation" | "accepted" | "in_service" | "completed" | "cancelled" | "declined"; queue_date: string; position: number; checked_in_at: string; validated_at: string | null; validated_by: string | null; notes: string | null; created_at: string; updated_at: string; appointment_id: string | null; public_reference: string; public_idempotency_key: string | null; queue_consent_at: string | null; queue_notice_version: string | null; source: "public_qr" | "staff" };
        Insert: { id?: string; business_id: string; customer_id: string; service_id: string; preferred_professional_id?: string | null; assigned_professional_id?: string | null; status?: "waiting_validation" | "accepted" | "in_service" | "completed" | "cancelled" | "declined"; queue_date: string; position: number; checked_in_at?: string; validated_at?: string | null; validated_by?: string | null; notes?: string | null; created_at?: string; updated_at?: string; appointment_id?: string | null; public_reference?: string; public_idempotency_key?: string | null; queue_consent_at?: string | null; queue_notice_version?: string | null; source?: "public_qr" | "staff" };
        Update: { id?: string; business_id?: string; customer_id?: string; service_id?: string; preferred_professional_id?: string | null; assigned_professional_id?: string | null; status?: "waiting_validation" | "accepted" | "in_service" | "completed" | "cancelled" | "declined"; queue_date?: string; position?: number; checked_in_at?: string; validated_at?: string | null; validated_by?: string | null; notes?: string | null; created_at?: string; updated_at?: string; appointment_id?: string | null; public_reference?: string; public_idempotency_key?: string | null; queue_consent_at?: string | null; queue_notice_version?: string | null; source?: "public_qr" | "staff" };
        Relationships: [];
      };
      whatsapp_reminder_templates: {
        Row: { id: string; business_id: string | null; template_key: "appointment_24h" | "appointment_2h"; name: string; body: string; is_active: boolean; created_at: string; updated_at: string };
        Insert: { id?: string; business_id?: string | null; template_key: "appointment_24h" | "appointment_2h"; name: string; body: string; is_active?: boolean; created_at?: string; updated_at?: string };
        Update: { id?: string; business_id?: string | null; template_key?: "appointment_24h" | "appointment_2h"; name?: string; body?: string; is_active?: boolean; created_at?: string; updated_at?: string };
        Relationships: [];
      };
      appointment_reminder_queue: {
        Row: { id: string; business_id: string; appointment_id: string; customer_id: string; template_id: string; reminder_kind: "appointment_24h" | "appointment_2h"; scheduled_for: string; send_window_starts_at: string; send_window_ends_at: string; status: "scheduled" | "cancelled"; consent_at: string; consent_version: string; template_body_snapshot: string; cancelled_at: string | null; cancellation_reason: string | null; created_at: string };
        Insert: { id?: string; business_id: string; appointment_id: string; customer_id: string; template_id: string; reminder_kind: "appointment_24h" | "appointment_2h"; scheduled_for: string; send_window_starts_at: string; send_window_ends_at: string; status?: "scheduled" | "cancelled"; consent_at: string; consent_version: string; template_body_snapshot: string; cancelled_at?: string | null; cancellation_reason?: string | null; created_at?: string };
        Update: { id?: string; business_id?: string; appointment_id?: string; customer_id?: string; template_id?: string; reminder_kind?: "appointment_24h" | "appointment_2h"; scheduled_for?: string; send_window_starts_at?: string; send_window_ends_at?: string; status?: "scheduled" | "cancelled"; consent_at?: string; consent_version?: string; template_body_snapshot?: string; cancelled_at?: string | null; cancellation_reason?: string | null; created_at?: string };
        Relationships: [];
      };
      internal_notifications: {
        Row: { id: string; business_id: string; recipient_user_id: string; event_type: "new_appointment" | "appointment_cancelled" | "appointment_rescheduled" | "appointment_check_in" | "queue_check_in" | "billing_past_due" | "billing_recovered"; title: string; body: string; entity_type: "appointment" | "walk_in_queue" | "subscription"; entity_id: string; event_key: string; read_at: string | null; created_at: string };
        Insert: { id?: string; business_id: string; recipient_user_id: string; event_type: "new_appointment" | "appointment_cancelled" | "appointment_rescheduled" | "appointment_check_in" | "queue_check_in" | "billing_past_due" | "billing_recovered"; title: string; body: string; entity_type: "appointment" | "walk_in_queue" | "subscription"; entity_id: string; event_key: string; read_at?: string | null; created_at?: string };
        Update: { id?: string; business_id?: string; recipient_user_id?: string; event_type?: "new_appointment" | "appointment_cancelled" | "appointment_rescheduled" | "appointment_check_in" | "queue_check_in" | "billing_past_due" | "billing_recovered"; title?: string; body?: string; entity_type?: "appointment" | "walk_in_queue" | "subscription"; entity_id?: string; event_key?: string; read_at?: string | null; created_at?: string };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      start_business_trial: { Args: { target_business_id: string; target_plan_code: "essencial" | "profissional" | "premium" }; Returns: string };
      business_feature_enabled: { Args: { target_business_id: string; target_feature: string }; Returns: boolean };
      business_program_entitlements: { Args: { target_business_id: string }; Returns: { hasSubscription: boolean; planCode: string | null; loyalty: boolean; digital_envelopes: boolean } };
      create_business_with_owner: {
        Args: { p_name: string; p_slug: string; p_segment?: string | null };
        Returns: string;
      };
      join_loyalty_program: {
        Args: { p_program_id: string; p_customer_id: string; p_customer_consent: boolean; p_consent_method: string };
        Returns: string;
      };
      record_loyalty_visit: {
        Args: { p_visit_id: string };
        Returns: { status: string; rewards_issued: string[] };
      };
      redeem_loyalty_reward: {
        Args: { p_reward_id: string; p_notes?: string | null };
        Returns: { status: string; redemption_id?: string };
      };
      create_loyalty_program: {
        Args: {
          p_business_id: string;
          p_name: string;
          p_description: string | null;
          p_stamps_required: number;
          p_reward_title: string;
          p_reward_description: string | null;
          p_validity_days?: number | null;
        };
        Returns: string;
      };
      set_loyalty_program_status: {
        Args: { p_program_id: string; p_status: string };
        Returns: string;
      };
      reverse_customer_visit: {
        Args: { p_visit_id: string; p_reason: string };
        Returns: { status: string; visit_id: string; reversed_at?: string; loyalty_reversals?: unknown[] };
      };
      mark_internal_notification_read: {
        Args: { p_business_id: string; p_notification_id: string };
        Returns: boolean;
      };
      staff_create_appointment: {
        Args: { p_business_id: string; p_customer_id: string; p_service_id: string; p_professional_id: string; p_starts_at: string; p_customer_notes?: string | null };
        Returns: string;
      };
      staff_reschedule_appointment: {
        Args: { p_business_id: string; p_appointment_id: string; p_service_id: string; p_professional_id: string; p_starts_at: string };
        Returns: string;
      };
      staff_complete_appointment: {
        Args: { p_business_id: string; p_appointment_id: string };
        Returns: { status: string; appointment_id: string; visit_id: string; loyalty: { status: string; rewards_issued: string[] } };
      };
      staff_cancel_appointment: {
        Args: { p_business_id: string; p_appointment_id: string; p_reason: string };
        Returns: string;
      };
      staff_create_calendar_block: {
        Args: { p_business_id: string; p_professional_id: string; p_starts_at: string; p_ends_at: string; p_reason: string };
        Returns: string;
      };
      staff_release_calendar_block: {
        Args: { p_business_id: string; p_block_id: string };
        Returns: string;
      };
      public_join_walk_in_queue: {
        Args: { p_token_hash: string; p_service_id: string; p_preferred_professional_id: string | null; p_customer_name: string; p_customer_phone: string; p_queue_consent: boolean; p_idempotency_key: string };
        Returns: { queueReference: string; queueDate: string; position: number; status: string } | { error: string };
      };
      staff_accept_walk_in_queue: {
        Args: { p_business_id: string; p_queue_id: string; p_professional_id: string; p_starts_at: string; p_customer_notes?: string | null };
        Returns: string;
      };
      staff_decline_walk_in_queue: {
        Args: { p_business_id: string; p_queue_id: string; p_reason: string };
        Returns: string;
      };
      set_customer_visit_payment_status: {
        Args: { p_business_id: string; p_visit_id: string; p_payment_status: "pending" | "paid" };
        Returns: { id: string; payment_status: "pending" | "paid"; paid_at: string | null };
      };
      get_digital_envelope_campaign_results: {
        Args: { p_business_id: string; p_campaign_id?: string | null; p_from?: string | null; p_to?: string | null };
        Returns: {
          period: { from: string; to: string; timezone: string };
          summary: {
            envelopes_total: number;
            envelopes_opened: number;
            returns: number;
            vouchers_issued: number;
            vouchers_used: number;
            vouchers_expired: number;
            new_friends_converted: number;
            gifts_reserved: number;
            gifts_delivered: number;
            completed_visits: number;
            paid_visits: number;
            pending_payment_visits: number;
            paid_revenue: number;
          };
        };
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
