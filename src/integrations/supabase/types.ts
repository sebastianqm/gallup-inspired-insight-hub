export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      admin_audit: {
        Row: {
          action: string
          actor_id: string
          changes: NonNullable<Json>
          completed_at: string | null
          created_at: string
          id: string
          status: string
          target_id: string | null
          target_label: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          changes?: NonNullable<Json>
          completed_at?: string | null
          created_at?: string
          id?: string
          status?: string
          target_id?: string | null
          target_label: string
        }
        Update: {
          action?: string
          actor_id?: string
          changes?: NonNullable<Json>
          completed_at?: string | null
          created_at?: string
          id?: string
          status?: string
          target_id?: string | null
          target_label?: string
        }
        Relationships: []
      }
      agent_usage: {
        Row: {
          agent: string
          cached_tokens: number | null
          completed_at: string | null
          cost: number | null
          cost_kind: string
          created_at: string
          currency: string | null
          error: string | null
          id: string
          input_tokens: number | null
          latency_ms: number | null
          model: string | null
          output_tokens: number | null
          provider: string
          run_id: string | null
          session_id: string
          status: string
          trace_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          agent: string
          cached_tokens?: number | null
          completed_at?: string | null
          cost?: number | null
          cost_kind?: string
          created_at?: string
          currency?: string | null
          error?: string | null
          id?: string
          input_tokens?: number | null
          latency_ms?: number | null
          model?: string | null
          output_tokens?: number | null
          provider: string
          run_id?: string | null
          session_id: string
          status?: string
          trace_id?: string | null
          user_id: string
        }
        Update: {
          agent?: string
          cached_tokens?: number | null
          completed_at?: string | null
          cost?: number | null
          cost_kind?: string
          created_at?: string
          currency?: string | null
          error?: string | null
          id?: string
          input_tokens?: number | null
          latency_ms?: number | null
          model?: string | null
          output_tokens?: number | null
          provider?: string
          run_id?: string | null
          session_id?: string
          status?: string
          trace_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      ai_agent_audit: {
        Row: {
          action: string
          actor_id: string
          agent_id: string | null
          created_at: string
          detail: NonNullable<Json>
          id: number
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          agent_id?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          id?: never
        }
        Update: {
          action?: string
          actor_id?: string
          agent_id?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          id?: never
        }
        Relationships: [
          {
            foreignKeyName: "ai_agent_audit_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "ai_agents"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_agent_conversations: {
        Row: {
          agent_id: string
          created_at: string
          id: string
          owner_id: string
          team_id: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          created_at?: string
          id?: string
          owner_id: string
          team_id?: string | null
          title?: string
        }
        Update: {
          agent_id?: string
          created_at?: string
          id?: string
          owner_id?: string
          team_id?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_agent_conversations_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "ai_agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_agent_conversations_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["team_id"]
          },
        ]
      }
      ai_agent_events: {
        Row: {
          agent_id: string
          conversation_id: string | null
          created_at: string
          execution_id: string | null
          id: number
          idempotency_key: string
          kind: string
          owner_id: string
          payload: NonNullable<Json>
          version_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          conversation_id?: string | null
          created_at?: string
          execution_id?: string | null
          id?: never
          idempotency_key: string
          kind: string
          owner_id: string
          payload?: NonNullable<Json>
          version_id?: string | null
        }
        Update: {
          agent_id?: string
          conversation_id?: string | null
          created_at?: string
          execution_id?: string | null
          id?: never
          idempotency_key?: string
          kind?: string
          owner_id?: string
          payload?: NonNullable<Json>
          version_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_agent_events_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "ai_agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_agent_events_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_agent_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_agent_events_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "ai_agent_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_agent_jobs: {
        Row: {
          agent_id: string | null
          created_at: string
          error: string | null
          finished_at: string | null
          id: string
          kind: string
          manifest: NonNullable<Json>
          owner_id: string
          status: string
          storage_path: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          kind: string
          manifest?: NonNullable<Json>
          owner_id: string
          status?: string
          storage_path?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          kind?: string
          manifest?: NonNullable<Json>
          owner_id?: string
          status?: string
          storage_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_agent_jobs_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "ai_agents"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_agent_memory: {
        Row: {
          agent_id: string
          confidence: string
          content: string
          conversation_id: string | null
          created_at: string
          id: string
          kind: string
          owner_id: string
          source_event_id: number
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          confidence?: string
          content: string
          conversation_id?: string | null
          created_at?: string
          id?: string
          kind?: string
          owner_id: string
          source_event_id: number
        }
        Update: {
          agent_id?: string
          confidence?: string
          content?: string
          conversation_id?: string | null
          created_at?: string
          id?: string
          kind?: string
          owner_id?: string
          source_event_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "ai_agent_memory_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "ai_agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_agent_memory_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_agent_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_agent_memory_source_event_id_fkey"
            columns: ["source_event_id"]
            isOneToOne: false
            referencedRelation: "ai_agent_events"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_agent_production: {
        Row: {
          agent_id: string | null
          agent_key: string
          config_version_id: string | null
          mode: string
          prompt_version_id: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          agent_key: string
          config_version_id?: string | null
          mode?: string
          prompt_version_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          agent_id?: string | null
          agent_key?: string
          config_version_id?: string | null
          mode?: string
          prompt_version_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      ai_agent_production_history: {
        Row: {
          action: string
          actor_id: string | null
          agent_id: string | null
          agent_key: string
          config_version_id: string | null
          created_at: string
          detail: NonNullable<Json>
          id: number
          prompt_version_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          agent_id?: string | null
          agent_key: string
          config_version_id?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          id?: number
          prompt_version_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          agent_id?: string | null
          agent_key?: string
          config_version_id?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          id?: number
          prompt_version_id?: string | null
        }
        Relationships: []
      }
      ai_agent_versions: {
        Row: {
          agent_id: string
          author_id: string
          checksum: string
          content: NonNullable<Json>
          created_at: string
          id: string
          kind: string
          notes: string
          version: number
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          author_id: string
          checksum: string
          content: NonNullable<Json>
          created_at?: string
          id?: string
          kind: string
          notes?: string
          version: number
        }
        Update: {
          agent_id?: string
          author_id?: string
          checksum?: string
          content?: NonNullable<Json>
          created_at?: string
          id?: string
          kind?: string
          notes?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "ai_agent_versions_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "ai_agents"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_agents: {
        Row: {
          builtin_key: string | null
          created_at: string
          created_by: string
          description: string
          environment: string
          id: string
          identifier: string
          name: string
          responsibilities: string
          retention_days: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          builtin_key?: string | null
          created_at?: string
          created_by: string
          description?: string
          environment?: string
          id?: string
          identifier: string
          name: string
          responsibilities?: string
          retention_days?: number
          status?: string
          updated_at?: string
        }
        Update: {
          builtin_key?: string | null
          created_at?: string
          created_by?: string
          description?: string
          environment?: string
          id?: string
          identifier?: string
          name?: string
          responsibilities?: string
          retention_days?: number
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      ai_provider_accounts: {
        Row: {
          account_type: string
          api_version: string | null
          created_at: string
          created_by: string
          credential_ciphertext: string
          deployment: string | null
          enabled: boolean
          endpoint: string | null
          id: string
          label: string
          last_test_at: string | null
          last_test_ok: boolean | null
          provider: string
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          account_type: string
          api_version?: string | null
          created_at?: string
          created_by: string
          credential_ciphertext: string
          deployment?: string | null
          enabled?: boolean
          endpoint?: string | null
          id?: string
          label: string
          last_test_at?: string | null
          last_test_ok?: boolean | null
          provider: string
          updated_at?: string
          updated_by: string
        }
        Update: {
          account_type?: string
          api_version?: string | null
          created_at?: string
          created_by?: string
          credential_ciphertext?: string
          deployment?: string | null
          enabled?: boolean
          endpoint?: string | null
          id?: string
          label?: string
          last_test_at?: string | null
          last_test_ok?: boolean | null
          provider?: string
          updated_at?: string
          updated_by?: string
        }
        Relationships: []
      }
      app_config_drafts: {
        Row: {
          payload: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          payload?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          payload?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      app_config_versions: {
        Row: {
          author_id: string
          created_at: string
          id: string
          payload: NonNullable<Json>
          restored_from: number | null
          status: string
          summary: NonNullable<Json>
          version: number
        }
        ComputedFields: never
        Insert: {
          author_id: string
          created_at?: string
          id?: string
          payload: NonNullable<Json>
          restored_from?: number | null
          status?: string
          summary?: NonNullable<Json>
          version: number
        }
        Update: {
          author_id?: string
          created_at?: string
          id?: string
          payload?: NonNullable<Json>
          restored_from?: number | null
          status?: string
          summary?: NonNullable<Json>
          version?: number
        }
        Relationships: []
      }
      app_media_assets: {
        Row: {
          alt: string
          created_at: string
          id: string
          mime: string
          path: string
          size_bytes: number
          slot: string
          uploaded_by: string
          url: string
        }
        ComputedFields: never
        Insert: {
          alt?: string
          created_at?: string
          id?: string
          mime: string
          path: string
          size_bytes: number
          slot: string
          uploaded_by: string
          url: string
        }
        Update: {
          alt?: string
          created_at?: string
          id?: string
          mime?: string
          path?: string
          size_bytes?: number
          slot?: string
          uploaded_by?: string
          url?: string
        }
        Relationships: []
      }
      block_connection_events: {
        Row: {
          created_at: string
          event_key: string
          evidence_refs: NonNullable<Json>
          from_block_id: string
          id: string
          is_simulated: boolean
          job_id: string | null
          kind: string
          reason: string
          sim_batch_id: string | null
          snapshot: NonNullable<Json>
          to_block_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_key: string
          evidence_refs?: NonNullable<Json>
          from_block_id: string
          id?: string
          is_simulated?: boolean
          job_id?: string | null
          kind: string
          reason: string
          sim_batch_id?: string | null
          snapshot?: NonNullable<Json>
          to_block_id: string
        }
        Update: {
          created_at?: string
          event_key?: string
          evidence_refs?: NonNullable<Json>
          from_block_id?: string
          id?: string
          is_simulated?: boolean
          job_id?: string | null
          kind?: string
          reason?: string
          sim_batch_id?: string | null
          snapshot?: NonNullable<Json>
          to_block_id?: string
        }
        Relationships: []
      }
      block_costs: {
        Row: {
          block_id: string
          cost_per_team: number | null
          format: string | null
          materials_cost: number
          note: string | null
          sessions: number | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          block_id: string
          cost_per_team?: number | null
          format?: string | null
          materials_cost?: number
          note?: string | null
          sessions?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          block_id?: string
          cost_per_team?: number | null
          format?: string | null
          materials_cost?: number
          note?: string | null
          sessions?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "block_costs_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: true
            referencedRelation: "blocks"
            referencedColumns: ["block_id"]
          },
        ]
      }
      block_edges: {
        Row: {
          from_block_id: string
          to_block_id: string
        }
        ComputedFields: never
        Insert: {
          from_block_id: string
          to_block_id: string
        }
        Update: {
          from_block_id?: string
          to_block_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "block_edges_from_block_id_fkey"
            columns: ["from_block_id"]
            isOneToOne: false
            referencedRelation: "blocks"
            referencedColumns: ["block_id"]
          },
          {
            foreignKeyName: "block_edges_to_block_id_fkey"
            columns: ["to_block_id"]
            isOneToOne: false
            referencedRelation: "blocks"
            referencedColumns: ["block_id"]
          },
        ]
      }
      block_history: {
        Row: {
          action: string
          actor_id: string | null
          actor_label: string
          block_id: string
          changes: NonNullable<Json>
          created_at: string
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_label: string
          block_id: string
          changes?: NonNullable<Json>
          created_at?: string
          id?: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_label?: string
          block_id?: string
          changes?: NonNullable<Json>
          created_at?: string
          id?: string
        }
        Relationships: []
      }
      block_learning_control: {
        Row: {
          id: boolean
          lease_token: string | null
          lease_until: string | null
          pause_reason: string | null
          paused: boolean
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          lease_token?: string | null
          lease_until?: string | null
          pause_reason?: string | null
          paused?: boolean
        }
        Update: {
          id?: boolean
          lease_token?: string | null
          lease_until?: string | null
          pause_reason?: string | null
          paused?: boolean
        }
        Relationships: []
      }
      block_learning_jobs: {
        Row: {
          cause: string
          context_snapshot: Json | null
          created_at: string
          error: string | null
          finished_at: string | null
          id: string
          is_simulated: boolean
          lease_token: string | null
          lease_until: string | null
          model: string | null
          plan_id: string
          result: Json | null
          revision: string
          sim_batch_id: string | null
          started_at: string | null
          status: string
          usage: Json | null
        }
        ComputedFields: never
        Insert: {
          cause: string
          context_snapshot?: Json | null
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          is_simulated?: boolean
          lease_token?: string | null
          lease_until?: string | null
          model?: string | null
          plan_id: string
          result?: Json | null
          revision: string
          sim_batch_id?: string | null
          started_at?: string | null
          status?: string
          usage?: Json | null
        }
        Update: {
          cause?: string
          context_snapshot?: Json | null
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          is_simulated?: boolean
          lease_token?: string | null
          lease_until?: string | null
          model?: string | null
          plan_id?: string
          result?: Json | null
          revision?: string
          sim_batch_id?: string | null
          started_at?: string | null
          status?: string
          usage?: Json | null
        }
        Relationships: []
      }
      blocks: {
        Row: {
          actor: string | null
          block_id: string
          cadence: string | null
          cost_per_team: number | null
          created_by: string | null
          duration_minutes: number | null
          eligibility_rules: NonNullable<Json>
          engagement_need: string | null
          evidence_note: string | null
          evidence_source_ids: string[]
          evidence_strength: string | null
          exclusion_rules: NonNullable<Json>
          inactive_reason: string | null
          instructions: string | null
          maturity: string
          measurement: string | null
          name: string
          objective: string | null
          origin: string
          q12_item: string
          q12_level: string | null
          review_details: NonNullable<Json>
          review_state: string
          risk_notes: string | null
          status: string
          trial_ends_at: string | null
          trial_started_at: string | null
          updated_at: string
          updated_by: string | null
          version: number
          version_label: string | null
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          block_id: string
          cadence?: string | null
          cost_per_team?: number | null
          created_by?: string | null
          duration_minutes?: number | null
          eligibility_rules?: NonNullable<Json>
          engagement_need?: string | null
          evidence_note?: string | null
          evidence_source_ids?: string[]
          evidence_strength?: string | null
          exclusion_rules?: NonNullable<Json>
          inactive_reason?: string | null
          instructions?: string | null
          maturity?: string
          measurement?: string | null
          name: string
          objective?: string | null
          origin?: string
          q12_item: string
          q12_level?: string | null
          review_details?: NonNullable<Json>
          review_state?: string
          risk_notes?: string | null
          status?: string
          trial_ends_at?: string | null
          trial_started_at?: string | null
          updated_at?: string
          updated_by?: string | null
          version?: number
          version_label?: string | null
        }
        Update: {
          actor?: string | null
          block_id?: string
          cadence?: string | null
          cost_per_team?: number | null
          created_by?: string | null
          duration_minutes?: number | null
          eligibility_rules?: NonNullable<Json>
          engagement_need?: string | null
          evidence_note?: string | null
          evidence_source_ids?: string[]
          evidence_strength?: string | null
          exclusion_rules?: NonNullable<Json>
          inactive_reason?: string | null
          instructions?: string | null
          maturity?: string
          measurement?: string | null
          name?: string
          objective?: string | null
          origin?: string
          q12_item?: string
          q12_level?: string | null
          review_details?: NonNullable<Json>
          review_state?: string
          risk_notes?: string | null
          status?: string
          trial_ends_at?: string | null
          trial_started_at?: string | null
          updated_at?: string
          updated_by?: string | null
          version?: number
          version_label?: string | null
        }
        Relationships: []
      }
      browser_error_events: {
        Row: {
          browser: string
          category: string
          created_at: string
          fingerprint: string
          frames: string
          id: string
          message: string
          path: string
          source: string
        }
        ComputedFields: never
        Insert: {
          browser: string
          category: string
          created_at?: string
          fingerprint: string
          frames: string
          id?: string
          message: string
          path: string
          source: string
        }
        Update: {
          browser?: string
          category?: string
          created_at?: string
          fingerprint?: string
          frames?: string
          id?: string
          message?: string
          path?: string
          source?: string
        }
        Relationships: []
      }
      chat_messages: {
        Row: {
          agent: string | null
          block_id: string | null
          content: string
          created_at: string
          id: number
          role: string
          session_id: string
          team_id: string | null
          trace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent?: string | null
          block_id?: string | null
          content: string
          created_at?: string
          id?: number
          role: string
          session_id: string
          team_id?: string | null
          trace_id?: string | null
        }
        Update: {
          agent?: string | null
          block_id?: string | null
          content?: string
          created_at?: string
          id?: number
          role?: string
          session_id?: string
          team_id?: string | null
          trace_id?: string | null
        }
        Relationships: []
      }
      coach_greetings: {
        Row: {
          block_id: string
          content: string
          created_at: string
          id: string
          kind: string
          language: string
          request_key: string
          session_id: string
          trace_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          block_id: string
          content?: string
          created_at?: string
          id?: string
          kind: string
          language: string
          request_key: string
          session_id: string
          trace_id?: string
          user_id: string
        }
        Update: {
          block_id?: string
          content?: string
          created_at?: string
          id?: string
          kind?: string
          language?: string
          request_key?: string
          session_id?: string
          trace_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "coach_greetings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      coach_memory: {
        Row: {
          content: string
          created_at: string
          forgotten_at: string | null
          kind: string
          memory_id: string
          team_id: string
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          forgotten_at?: string | null
          kind: string
          memory_id?: string
          team_id: string
          title?: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          forgotten_at?: string | null
          kind?: string
          memory_id?: string
          team_id?: string
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      coach_sessions: {
        Row: {
          block_id: string
          close_reason: string | null
          closed_at: string | null
          coach_session_id: string
          is_simulated: boolean
          last_turn_at: string
          notes: NonNullable<Json>
          plan_id: string | null
          session_id: string
          sim_batch_id: string | null
          stage: string
          started_at: string
          status: string
          team_id: string
          turn_count: number
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          block_id: string
          close_reason?: string | null
          closed_at?: string | null
          coach_session_id?: string
          is_simulated?: boolean
          last_turn_at?: string
          notes?: NonNullable<Json>
          plan_id?: string | null
          session_id: string
          sim_batch_id?: string | null
          stage?: string
          started_at?: string
          status?: string
          team_id: string
          turn_count?: number
          user_id?: string | null
        }
        Update: {
          block_id?: string
          close_reason?: string | null
          closed_at?: string | null
          coach_session_id?: string
          is_simulated?: boolean
          last_turn_at?: string
          notes?: NonNullable<Json>
          plan_id?: string | null
          session_id?: string
          sim_batch_id?: string | null
          stage?: string
          started_at?: string
          status?: string
          team_id?: string
          turn_count?: number
          user_id?: string | null
        }
        Relationships: []
      }
      employees: {
        Row: {
          age_band: string | null
          employee_id: string
          employment_type: string | null
          exit_reason: string | null
          hire_date: string | null
          is_manager: boolean
          manager_id: string | null
          role: string | null
          role_level: string
          team_id: string
          tenure_band: string
          termination_date: string | null
          work_mode: string | null
        }
        ComputedFields: never
        Insert: {
          age_band?: string | null
          employee_id: string
          employment_type?: string | null
          exit_reason?: string | null
          hire_date?: string | null
          is_manager?: boolean
          manager_id?: string | null
          role?: string | null
          role_level: string
          team_id: string
          tenure_band: string
          termination_date?: string | null
          work_mode?: string | null
        }
        Update: {
          age_band?: string | null
          employee_id?: string
          employment_type?: string | null
          exit_reason?: string | null
          hire_date?: string | null
          is_manager?: boolean
          manager_id?: string | null
          role?: string | null
          role_level?: string
          team_id?: string
          tenure_band?: string
          termination_date?: string | null
          work_mode?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employees_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["team_id"]
          },
        ]
      }
      events: {
        Row: {
          actor_role: string
          block_id: string | null
          created_at: string
          event_code: string | null
          event_date: string | null
          event_id: number
          event_type: string
          is_simulated: boolean
          plan_id: string
          sim_batch_id: string | null
          step: number | null
        }
        ComputedFields: never
        Insert: {
          actor_role: string
          block_id?: string | null
          created_at?: string
          event_code?: string | null
          event_date?: string | null
          event_id?: number
          event_type: string
          is_simulated?: boolean
          plan_id: string
          sim_batch_id?: string | null
          step?: number | null
        }
        Update: {
          actor_role?: string
          block_id?: string | null
          created_at?: string
          event_code?: string | null
          event_date?: string | null
          event_id?: number
          event_type?: string
          is_simulated?: boolean
          plan_id?: string
          sim_batch_id?: string | null
          step?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "events_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "blocks"
            referencedColumns: ["block_id"]
          },
          {
            foreignKeyName: "events_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["plan_id"]
          },
        ]
      }
      finance_assumption_history: {
        Row: {
          after: Json | null
          before: Json | null
          changed_by: string | null
          created_at: string
          id: number
        }
        ComputedFields: never
        Insert: {
          after?: Json | null
          before?: Json | null
          changed_by?: string | null
          created_at?: string
          id?: number
        }
        Update: {
          after?: Json | null
          before?: Json | null
          changed_by?: string | null
          created_at?: string
          id?: number
        }
        Relationships: []
      }
      finance_assumptions: {
        Row: {
          absence_gap: number
          ad_coef: number
          ad_cutoff: number
          ai_cost_per_team_month: number
          annual_hours: number
          engaged_cutoff: number
          gm_bottom: number
          gm_top: number
          id: boolean
          include_turnover_absence: boolean
          labor_cost_multiplier: number
          ne_coef: number
          percentile_gap: number
          productivity_gap: number
          program_overhead_per_team: number
          replacement_multiplier: number
          turnover_gap_high: number
          turnover_gap_low: number
          turnover_split: number
          updated_at: string
          updated_by: string | null
          working_days: number
        }
        ComputedFields: never
        Insert: {
          absence_gap?: number
          ad_coef?: number
          ad_cutoff?: number
          ai_cost_per_team_month?: number
          annual_hours?: number
          engaged_cutoff?: number
          gm_bottom?: number
          gm_top?: number
          id?: boolean
          include_turnover_absence?: boolean
          labor_cost_multiplier?: number
          ne_coef?: number
          percentile_gap?: number
          productivity_gap?: number
          program_overhead_per_team?: number
          replacement_multiplier?: number
          turnover_gap_high?: number
          turnover_gap_low?: number
          turnover_split?: number
          updated_at?: string
          updated_by?: string | null
          working_days?: number
        }
        Update: {
          absence_gap?: number
          ad_coef?: number
          ad_cutoff?: number
          ai_cost_per_team_month?: number
          annual_hours?: number
          engaged_cutoff?: number
          gm_bottom?: number
          gm_top?: number
          id?: boolean
          include_turnover_absence?: boolean
          labor_cost_multiplier?: number
          ne_coef?: number
          percentile_gap?: number
          productivity_gap?: number
          program_overhead_per_team?: number
          replacement_multiplier?: number
          turnover_gap_high?: number
          turnover_gap_low?: number
          turnover_split?: number
          updated_at?: string
          updated_by?: string | null
          working_days?: number
        }
        Relationships: []
      }
      financial_impact_runs: {
        Row: {
          attribution: NonNullable<Json>
          baseline_wave: string
          created_at: string
          created_by: string | null
          followup_wave: string
          illustrative: boolean
          inputs: NonNullable<Json>
          results: NonNullable<Json>
          run_id: string
          suppressed: boolean
          team_id: string
          trace_id: string | null
        }
        ComputedFields: never
        Insert: {
          attribution: NonNullable<Json>
          baseline_wave: string
          created_at?: string
          created_by?: string | null
          followup_wave: string
          illustrative?: boolean
          inputs: NonNullable<Json>
          results: NonNullable<Json>
          run_id?: string
          suppressed?: boolean
          team_id: string
          trace_id?: string | null
        }
        Update: {
          attribution?: NonNullable<Json>
          baseline_wave?: string
          created_at?: string
          created_by?: string | null
          followup_wave?: string
          illustrative?: boolean
          inputs?: NonNullable<Json>
          results?: NonNullable<Json>
          run_id?: string
          suppressed?: boolean
          team_id?: string
          trace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "financial_impact_runs_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["team_id"]
          },
        ]
      }
      hr_plan_actions: {
        Row: {
          action: string
          actor_id: string | null
          actor_label: string | null
          block_id: string | null
          created_at: string
          detail: string | null
          id: string
          is_simulated: boolean
          plan_id: string
          sim_batch_id: string | null
          team_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_label?: string | null
          block_id?: string | null
          created_at?: string
          detail?: string | null
          id?: string
          is_simulated?: boolean
          plan_id: string
          sim_batch_id?: string | null
          team_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_label?: string | null
          block_id?: string | null
          created_at?: string
          detail?: string | null
          id?: string
          is_simulated?: boolean
          plan_id?: string
          sim_batch_id?: string | null
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hr_plan_actions_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "blocks"
            referencedColumns: ["block_id"]
          },
          {
            foreignKeyName: "hr_plan_actions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["plan_id"]
          },
          {
            foreignKeyName: "hr_plan_actions_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["team_id"]
          },
        ]
      }
      journey_events: {
        Row: {
          agent: string | null
          created_at: string
          id: string
          kind: string
          metadata: NonNullable<Json>
          module: string
          session_id: string
          status: string
          trace_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          agent?: string | null
          created_at?: string
          id?: string
          kind: string
          metadata?: NonNullable<Json>
          module: string
          session_id: string
          status?: string
          trace_id?: string | null
          user_id: string
        }
        Update: {
          agent?: string | null
          created_at?: string
          id?: string
          kind?: string
          metadata?: NonNullable<Json>
          module?: string
          session_id?: string
          status?: string
          trace_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      library_settings: {
        Row: {
          id: boolean
          manual_selection_snapshot: string | null
          max_active_blocks: number
          performance_snapshot: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          manual_selection_snapshot?: string | null
          max_active_blocks?: number
          performance_snapshot?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: boolean
          manual_selection_snapshot?: string | null
          max_active_blocks?: number
          performance_snapshot?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string
          category: string
          created_at: string
          entity_id: string | null
          event_key: string
          id: string
          module: string
          read_at: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          category: string
          created_at?: string
          entity_id?: string | null
          event_key: string
          id?: string
          module: string
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string
          category?: string
          created_at?: string
          entity_id?: string | null
          event_key?: string
          id?: string
          module?: string
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      outcomes: {
        Row: {
          baseline: number | null
          comparable_flag: boolean
          delta: number | null
          followup: number | null
          is_simulated: boolean
          metric_id: string
          n_baseline: number | null
          n_followup: number | null
          outcome_code: string | null
          outcome_id: number
          plan_id: string | null
          sim_batch_id: string | null
          team_id: string | null
          window_days: number | null
          window_label: string | null
        }
        ComputedFields: never
        Insert: {
          baseline?: number | null
          comparable_flag?: boolean
          delta?: number | null
          followup?: number | null
          is_simulated?: boolean
          metric_id: string
          n_baseline?: number | null
          n_followup?: number | null
          outcome_code?: string | null
          outcome_id?: number
          plan_id?: string | null
          sim_batch_id?: string | null
          team_id?: string | null
          window_days?: number | null
          window_label?: string | null
        }
        Update: {
          baseline?: number | null
          comparable_flag?: boolean
          delta?: number | null
          followup?: number | null
          is_simulated?: boolean
          metric_id?: string
          n_baseline?: number | null
          n_followup?: number | null
          outcome_code?: string | null
          outcome_id?: number
          plan_id?: string | null
          sim_batch_id?: string | null
          team_id?: string | null
          window_days?: number | null
          window_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "outcomes_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["plan_id"]
          },
          {
            foreignKeyName: "outcomes_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["team_id"]
          },
        ]
      }
      plan_blocks: {
        Row: {
          block_id: string
          completed_at: string | null
          completion_measure: string | null
          completion_status: string | null
          decision: string
          due_date: string | null
          is_simulated: boolean
          note: string | null
          owner: string | null
          plan_id: string
          position: number
          replaced_by_block_id: string | null
          score_effort: number | null
          score_evidence: number | null
          score_final: number | null
          score_learned: number | null
          score_relevance: number | null
          sim_batch_id: string | null
          start_date: string | null
          units_done: number | null
          units_planned: number | null
        }
        ComputedFields: never
        Insert: {
          block_id: string
          completed_at?: string | null
          completion_measure?: string | null
          completion_status?: string | null
          decision?: string
          due_date?: string | null
          is_simulated?: boolean
          note?: string | null
          owner?: string | null
          plan_id: string
          position: number
          replaced_by_block_id?: string | null
          score_effort?: number | null
          score_evidence?: number | null
          score_final?: number | null
          score_learned?: number | null
          score_relevance?: number | null
          sim_batch_id?: string | null
          start_date?: string | null
          units_done?: number | null
          units_planned?: number | null
        }
        Update: {
          block_id?: string
          completed_at?: string | null
          completion_measure?: string | null
          completion_status?: string | null
          decision?: string
          due_date?: string | null
          is_simulated?: boolean
          note?: string | null
          owner?: string | null
          plan_id?: string
          position?: number
          replaced_by_block_id?: string | null
          score_effort?: number | null
          score_evidence?: number | null
          score_final?: number | null
          score_learned?: number | null
          score_relevance?: number | null
          sim_batch_id?: string | null
          start_date?: string | null
          units_done?: number | null
          units_planned?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "plan_blocks_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "blocks"
            referencedColumns: ["block_id"]
          },
          {
            foreignKeyName: "plan_blocks_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["plan_id"]
          },
          {
            foreignKeyName: "plan_blocks_replaced_by_block_id_fkey"
            columns: ["replaced_by_block_id"]
            isOneToOne: false
            referencedRelation: "blocks"
            referencedColumns: ["block_id"]
          },
        ]
      }
      plan_followups: {
        Row: {
          answered_at: string | null
          answered_by: string | null
          baseline_score: number | null
          comparable: boolean
          delta: number | null
          did_what_we_said: string | null
          execution_score: number | null
          focus_item: string
          followup_date: string
          is_simulated: boolean
          made_difference: string | null
          n_baseline: number | null
          n_pulse: number | null
          participation: number | null
          plan_id: string
          pulse_closed_at: string | null
          pulse_score: number | null
          pulse_sent_at: string | null
          reference_delta: number | null
          reference_wave_id: string | null
          reference_wave_score: number | null
          sim_batch_id: string | null
          window_weeks: number | null
        }
        ComputedFields: never
        Insert: {
          answered_at?: string | null
          answered_by?: string | null
          baseline_score?: number | null
          comparable?: boolean
          delta?: number | null
          did_what_we_said?: string | null
          execution_score?: number | null
          focus_item: string
          followup_date: string
          is_simulated?: boolean
          made_difference?: string | null
          n_baseline?: number | null
          n_pulse?: number | null
          participation?: number | null
          plan_id: string
          pulse_closed_at?: string | null
          pulse_score?: number | null
          pulse_sent_at?: string | null
          reference_delta?: number | null
          reference_wave_id?: string | null
          reference_wave_score?: number | null
          sim_batch_id?: string | null
          window_weeks?: number | null
        }
        Update: {
          answered_at?: string | null
          answered_by?: string | null
          baseline_score?: number | null
          comparable?: boolean
          delta?: number | null
          did_what_we_said?: string | null
          execution_score?: number | null
          focus_item?: string
          followup_date?: string
          is_simulated?: boolean
          made_difference?: string | null
          n_baseline?: number | null
          n_pulse?: number | null
          participation?: number | null
          plan_id?: string
          pulse_closed_at?: string | null
          pulse_score?: number | null
          pulse_sent_at?: string | null
          reference_delta?: number | null
          reference_wave_id?: string | null
          reference_wave_score?: number | null
          sim_batch_id?: string | null
          window_weeks?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "plan_followups_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: true
            referencedRelation: "plans"
            referencedColumns: ["plan_id"]
          },
          {
            foreignKeyName: "plan_followups_reference_wave_id_fkey"
            columns: ["reference_wave_id"]
            isOneToOne: false
            referencedRelation: "survey_waves"
            referencedColumns: ["wave_id"]
          },
        ]
      }
      plan_member_activity: {
        Row: {
          block_id: string
          created_at: string
          employee_id: string
          id: string
          is_simulated: boolean
          kind: string
          plan_id: string
          sim_batch_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          block_id?: string
          created_at?: string
          employee_id: string
          id?: string
          is_simulated?: boolean
          kind: string
          plan_id: string
          sim_batch_id?: string | null
          user_id?: string | null
        }
        Update: {
          block_id?: string
          created_at?: string
          employee_id?: string
          id?: string
          is_simulated?: boolean
          kind?: string
          plan_id?: string
          sim_batch_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "plan_member_activity_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "plan_member_activity_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["plan_id"]
          },
        ]
      }
      plan_member_messages: {
        Row: {
          body: string
          created_at: string
          employee_id: string
          id: string
          is_simulated: boolean
          kind: string
          plan_id: string
          sender_id: string | null
          sender_role: string
          sim_batch_id: string | null
          team_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          employee_id: string
          id?: string
          is_simulated?: boolean
          kind?: string
          plan_id: string
          sender_id?: string | null
          sender_role: string
          sim_batch_id?: string | null
          team_id: string
        }
        Update: {
          body?: string
          created_at?: string
          employee_id?: string
          id?: string
          is_simulated?: boolean
          kind?: string
          plan_id?: string
          sender_id?: string | null
          sender_role?: string
          sim_batch_id?: string | null
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_member_messages_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "plan_member_messages_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["plan_id"]
          },
          {
            foreignKeyName: "plan_member_messages_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["team_id"]
          },
        ]
      }
      plan_pulse_answers: {
        Row: {
          answered_at: string
          employee_id: string
          is_simulated: boolean
          plan_id: string
          score: number
          sim_batch_id: string | null
        }
        ComputedFields: never
        Insert: {
          answered_at?: string
          employee_id: string
          is_simulated?: boolean
          plan_id: string
          score: number
          sim_batch_id?: string | null
        }
        Update: {
          answered_at?: string
          employee_id?: string
          is_simulated?: boolean
          plan_id?: string
          score?: number
          sim_batch_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "plan_pulse_answers_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "plan_pulse_answers_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["plan_id"]
          },
        ]
      }
      plan_recommendations: {
        Row: {
          block_id: string
          created_at: string
          in_final_plan: boolean
          is_simulated: boolean
          manager_action: string | null
          plan_id: string
          rank: number
          score_effort: number | null
          score_evidence: number | null
          score_final: number | null
          score_learned: number | null
          score_relevance: number | null
          sim_batch_id: string | null
        }
        ComputedFields: never
        Insert: {
          block_id: string
          created_at?: string
          in_final_plan?: boolean
          is_simulated?: boolean
          manager_action?: string | null
          plan_id: string
          rank: number
          score_effort?: number | null
          score_evidence?: number | null
          score_final?: number | null
          score_learned?: number | null
          score_relevance?: number | null
          sim_batch_id?: string | null
        }
        Update: {
          block_id?: string
          created_at?: string
          in_final_plan?: boolean
          is_simulated?: boolean
          manager_action?: string | null
          plan_id?: string
          rank?: number
          score_effort?: number | null
          score_evidence?: number | null
          score_final?: number | null
          score_learned?: number | null
          score_relevance?: number | null
          sim_batch_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "plan_recommendations_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "blocks"
            referencedColumns: ["block_id"]
          },
          {
            foreignKeyName: "plan_recommendations_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["plan_id"]
          },
        ]
      }
      plans: {
        Row: {
          accepted_at: string | null
          block_sequence: string | null
          closed_at: string | null
          created_at: string
          created_by: string | null
          decided_by: string | null
          decision: string | null
          focus_item: string | null
          follow_up_date: string | null
          is_draft: boolean
          is_simulated: boolean
          manager_change_summary: string | null
          plan_id: string
          recommendation_explanation: string | null
          recommended_sequence: string | null
          recommender_version: string
          signal_id: string | null
          sim_batch_id: string | null
          size_exception: boolean
          size_exception_reason: string | null
          source_wave_id: string | null
          status: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          block_sequence?: string | null
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          decided_by?: string | null
          decision?: string | null
          focus_item?: string | null
          follow_up_date?: string | null
          is_draft?: boolean
          is_simulated?: boolean
          manager_change_summary?: string | null
          plan_id?: string
          recommendation_explanation?: string | null
          recommended_sequence?: string | null
          recommender_version?: string
          signal_id?: string | null
          sim_batch_id?: string | null
          size_exception?: boolean
          size_exception_reason?: string | null
          source_wave_id?: string | null
          status?: string
          team_id: string
        }
        Update: {
          accepted_at?: string | null
          block_sequence?: string | null
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          decided_by?: string | null
          decision?: string | null
          focus_item?: string | null
          follow_up_date?: string | null
          is_draft?: boolean
          is_simulated?: boolean
          manager_change_summary?: string | null
          plan_id?: string
          recommendation_explanation?: string | null
          recommended_sequence?: string | null
          recommender_version?: string
          signal_id?: string | null
          sim_batch_id?: string | null
          size_exception?: boolean
          size_exception_reason?: string | null
          source_wave_id?: string | null
          status?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plans_signal_id_fkey"
            columns: ["signal_id"]
            isOneToOne: false
            referencedRelation: "signals"
            referencedColumns: ["signal_id"]
          },
          {
            foreignKeyName: "plans_source_wave_id_fkey"
            columns: ["source_wave_id"]
            isOneToOne: false
            referencedRelation: "survey_waves"
            referencedColumns: ["wave_id"]
          },
          {
            foreignKeyName: "plans_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["team_id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          employee_id: string | null
          full_name: string | null
          id: string
          team_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id?: string | null
          full_name?: string | null
          id: string
          team_id?: string | null
        }
        Update: {
          created_at?: string
          employee_id?: string | null
          full_name?: string | null
          id?: string
          team_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "profiles_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["team_id"]
          },
        ]
      }
      q12_items: {
        Row: {
          item_id: string
          level: string
          short_label: string
        }
        ComputedFields: never
        Insert: {
          item_id: string
          level: string
          short_label: string
        }
        Update: {
          item_id?: string
          level?: string
          short_label?: string
        }
        Relationships: []
      }
      signals: {
        Row: {
          baseline_value: number | null
          company_value: number | null
          computed_at: string
          confidence: string | null
          current_value: number | null
          delta: number | null
          is_simulated: boolean
          metric_id: string | null
          note: string | null
          respondents: number | null
          segment_definition: string | null
          signal_id: string
          sim_batch_id: string | null
          team_id: string
        }
        ComputedFields: never
        Insert: {
          baseline_value?: number | null
          company_value?: number | null
          computed_at?: string
          confidence?: string | null
          current_value?: number | null
          delta?: number | null
          is_simulated?: boolean
          metric_id?: string | null
          note?: string | null
          respondents?: number | null
          segment_definition?: string | null
          signal_id?: string
          sim_batch_id?: string | null
          team_id: string
        }
        Update: {
          baseline_value?: number | null
          company_value?: number | null
          computed_at?: string
          confidence?: string | null
          current_value?: number | null
          delta?: number | null
          is_simulated?: boolean
          metric_id?: string | null
          note?: string | null
          respondents?: number | null
          segment_definition?: string | null
          signal_id?: string
          sim_batch_id?: string | null
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "signals_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["team_id"]
          },
        ]
      }
      sources: {
        Row: {
          citation: string
          read_in_full: boolean
          source_id: string
          summary: string | null
          tsv: unknown
          url: string | null
        }
        ComputedFields: never
        Insert: {
          citation: string
          read_in_full?: boolean
          source_id: string
          summary?: string | null
          tsv?: never
          url?: string | null
        }
        Update: {
          citation?: string
          read_in_full?: boolean
          source_id?: string
          summary?: string | null
          tsv?: never
          url?: string | null
        }
        Relationships: []
      }
      survey_answers: {
        Row: {
          employee_id: string
          item_id: string
          response_id: string
          score: number
          survey_date: string
          team_id: string
          wave_id: string
        }
        ComputedFields: never
        Insert: {
          employee_id: string
          item_id: string
          response_id: string
          score: number
          survey_date: string
          team_id: string
          wave_id: string
        }
        Update: {
          employee_id?: string
          item_id?: string
          response_id?: string
          score?: number
          survey_date?: string
          team_id?: string
          wave_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "survey_answers_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "survey_answers_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "q12_items"
            referencedColumns: ["item_id"]
          },
          {
            foreignKeyName: "survey_answers_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["team_id"]
          },
          {
            foreignKeyName: "survey_answers_wave_id_fkey"
            columns: ["wave_id"]
            isOneToOne: false
            referencedRelation: "survey_waves"
            referencedColumns: ["wave_id"]
          },
        ]
      }
      survey_responses: {
        Row: {
          employee_id: string
          q01: number
          q02: number
          q03: number
          q04: number
          q05: number
          q06: number
          q07: number
          q08: number
          q09: number
          q10: number
          q11: number
          q12: number
          response_id: number
          team_id: string
          wave_id: string
        }
        ComputedFields: never
        Insert: {
          employee_id: string
          q01: number
          q02: number
          q03: number
          q04: number
          q05: number
          q06: number
          q07: number
          q08: number
          q09: number
          q10: number
          q11: number
          q12: number
          response_id?: number
          team_id: string
          wave_id: string
        }
        Update: {
          employee_id?: string
          q01?: number
          q02?: number
          q03?: number
          q04?: number
          q05?: number
          q06?: number
          q07?: number
          q08?: number
          q09?: number
          q10?: number
          q11?: number
          q12?: number
          response_id?: number
          team_id?: string
          wave_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "survey_responses_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "survey_responses_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["team_id"]
          },
          {
            foreignKeyName: "survey_responses_wave_id_fkey"
            columns: ["wave_id"]
            isOneToOne: false
            referencedRelation: "survey_waves"
            referencedColumns: ["wave_id"]
          },
        ]
      }
      survey_waves: {
        Row: {
          wave_date: string
          wave_id: string
          wave_type: string
        }
        ComputedFields: never
        Insert: {
          wave_date: string
          wave_id: string
          wave_type: string
        }
        Update: {
          wave_date?: string
          wave_id?: string
          wave_type?: string
        }
        Relationships: []
      }
      system_check_steps: {
        Row: {
          description: string
          detail: string | null
          finished_at: string | null
          id: string
          name: string
          position: number
          run_id: string
          started_at: string
          status: string
          suite: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          description: string
          detail?: string | null
          finished_at?: string | null
          id?: string
          name: string
          position: number
          run_id: string
          started_at?: string
          status?: string
          suite: string
          user_id: string
        }
        Update: {
          description?: string
          detail?: string | null
          finished_at?: string | null
          id?: string
          name?: string
          position?: number
          run_id?: string
          started_at?: string
          status?: string
          suite?: string
          user_id?: string
        }
        Relationships: []
      }
      team_financials: {
        Row: {
          absence_days_per_employee: number
          annual_turnover: number
          avg_salary: number
          revenue_per_employee: number | null
          team_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          absence_days_per_employee: number
          annual_turnover: number
          avg_salary: number
          revenue_per_employee?: number | null
          team_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          absence_days_per_employee?: number
          annual_turnover?: number
          avg_salary?: number
          revenue_per_employee?: number | null
          team_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "team_financials_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: true
            referencedRelation: "teams"
            referencedColumns: ["team_id"]
          },
        ]
      }
      team_period_reviews: {
        Row: {
          action: string
          chosen_focus: string | null
          created_at: string
          id: string
          is_simulated: boolean
          lowest_items: string[] | null
          note: string | null
          plan_id: string | null
          reviewed_on: string | null
          sim_batch_id: string | null
          suggested_focus: string | null
          team_id: string
          wave_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          chosen_focus?: string | null
          created_at?: string
          id?: string
          is_simulated?: boolean
          lowest_items?: string[] | null
          note?: string | null
          plan_id?: string | null
          reviewed_on?: string | null
          sim_batch_id?: string | null
          suggested_focus?: string | null
          team_id: string
          wave_id: string
        }
        Update: {
          action?: string
          chosen_focus?: string | null
          created_at?: string
          id?: string
          is_simulated?: boolean
          lowest_items?: string[] | null
          note?: string | null
          plan_id?: string | null
          reviewed_on?: string | null
          sim_batch_id?: string | null
          suggested_focus?: string | null
          team_id?: string
          wave_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_period_reviews_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["plan_id"]
          },
          {
            foreignKeyName: "team_period_reviews_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["team_id"]
          },
          {
            foreignKeyName: "team_period_reviews_wave_id_fkey"
            columns: ["wave_id"]
            isOneToOne: false
            referencedRelation: "survey_waves"
            referencedColumns: ["wave_id"]
          },
        ]
      }
      teams: {
        Row: {
          company: string | null
          department: string | null
          function: string
          headcount: number
          location: string | null
          manager_id: string | null
          manager_name: string
          name: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          company?: string | null
          department?: string | null
          function: string
          headcount: number
          location?: string | null
          manager_id?: string | null
          manager_name: string
          name: string
          team_id: string
        }
        Update: {
          company?: string | null
          department?: string | null
          function?: string
          headcount?: number
          location?: string | null
          manager_id?: string | null
          manager_name?: string
          name?: string
          team_id?: string
        }
        Relationships: []
      }
      traces: {
        Row: {
          created_at: string
          inputs: NonNullable<Json>
          is_simulated: boolean
          model_version: string | null
          module_calls: NonNullable<Json>
          plan_id: string | null
          request_type: string
          sim_batch_id: string | null
          trace_id: string
          validator_results: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          inputs?: NonNullable<Json>
          is_simulated?: boolean
          model_version?: string | null
          module_calls?: NonNullable<Json>
          plan_id?: string | null
          request_type: string
          sim_batch_id?: string | null
          trace_id?: string
          validator_results?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          inputs?: NonNullable<Json>
          is_simulated?: boolean
          model_version?: string | null
          module_calls?: NonNullable<Json>
          plan_id?: string | null
          request_type?: string
          sim_batch_id?: string | null
          trace_id?: string
          validator_results?: NonNullable<Json>
        }
        Relationships: []
      }
      user_access: {
        Row: {
          allowed: boolean
          resource: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          allowed: boolean
          resource: string
          updated_at?: string
          user_id: string
        }
        Update: {
          allowed?: boolean
          resource?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_admin_state: {
        Row: {
          deleted_at: string | null
          enabled: boolean
          last_seen_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          deleted_at?: string | null
          enabled?: boolean
          last_seen_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          deleted_at?: string | null
          enabled?: boolean
          last_seen_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      agent_team_financial_impact: {
        Row: {
          ad_pct_change: number | null
          attribution: Json | null
          created_at: string | null
          followup_wave: string | null
          grand_mean_change: number | null
          illustrative: boolean | null
          implementation_cost: number | null
          net_impact: number | null
          roi: number | null
          suppressed: boolean | null
          team_id: string | null
          total_impact: number | null
        }
        ComputedFields: never
        Insert: {
          ad_pct_change?: never
          attribution?: never
          created_at?: string | null
          followup_wave?: string | null
          grand_mean_change?: never
          illustrative?: boolean | null
          implementation_cost?: never
          net_impact?: never
          roi?: never
          suppressed?: boolean | null
          team_id?: string | null
          total_impact?: never
        }
        Update: {
          ad_pct_change?: never
          attribution?: never
          created_at?: string | null
          followup_wave?: string | null
          grand_mean_change?: never
          illustrative?: boolean | null
          implementation_cost?: never
          net_impact?: never
          roi?: never
          suppressed?: boolean | null
          team_id?: string | null
          total_impact?: never
        }
        Relationships: [
          {
            foreignKeyName: "financial_impact_runs_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["team_id"]
          },
        ]
      }
      app_config_published: {
        Row: {
          created_at: string | null
          payload: Json | null
          version: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      block_connection_stats: {
        Row: {
          avg_change: number | null
          both_completed: number | null
          catalog_link: boolean | null
          focus_item: string | null
          from_block_id: string | null
          improved: number | null
          outcomes: number | null
          simulated_plans: number | null
          times_used: number | null
          to_block_id: string | null
          worse: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      block_learning_stats: {
        Row: {
          avg_change: number | null
          block_id: string | null
          completed: number | null
          completion_rate: number | null
          focus_item: string | null
          improved: number | null
          not_done: number | null
          outcomes: number | null
          partial: number | null
          simulated_plans: number | null
          times_accepted: number | null
          times_in_plans: number | null
          times_recommended: number | null
          worse: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      block_trial_links: {
        Row: {
          from_block_id: string | null
          reason: string | null
          suggested_at: string | null
          to_block_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      team_financial_impact_public: {
        Row: {
          ad_pct_change: number | null
          baseline_wave: string | null
          block_observations: Json | null
          carried_items: Json | null
          created_at: string | null
          followup_wave: string | null
          grand_mean_change: number | null
          illustrative: boolean | null
          implementation_cost: number | null
          measured_items: Json | null
          n: number | null
          net_impact: number | null
          potential_impact: number | null
          roi: number | null
          run_id: string | null
          suppressed: boolean | null
          team_id: string | null
          total_impact: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "financial_impact_runs_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["team_id"]
          },
        ]
      }
      team_q12_scores: {
        Row: {
          favorable_pct: number | null
          item_id: string | null
          mean_score: number | null
          respondents: number | null
          suppressed: boolean | null
          team_id: string | null
          wave_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "survey_answers_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "q12_items"
            referencedColumns: ["item_id"]
          },
          {
            foreignKeyName: "survey_answers_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["team_id"]
          },
          {
            foreignKeyName: "survey_answers_wave_id_fkey"
            columns: ["wave_id"]
            isOneToOne: false
            referencedRelation: "survey_waves"
            referencedColumns: ["wave_id"]
          },
        ]
      }
    }
    Functions: {
      admin_update_user_settings: {
        Args: {
          p_access: Json
          p_actor: string
          p_enabled: boolean
          p_label: string
          p_name: string
          p_role: Database["public"]["Enums"]["app_role"]
          p_target: string
          p_team: string
        }
        Returns: undefined
      }
      ai_agent_admin_change: {
        Args: {
          p_action: string
          p_actor: string
          p_agent: string
          p_data: Json
        }
        Returns: Json
      }
      ai_agent_finish_turn: {
        Args: {
          p_actor: string
          p_agent: string
          p_answer: string
          p_conversation: string
          p_execution: string
          p_prompt: string
          p_usage: Json
        }
        Returns: boolean
      }
      ai_agent_import_package: {
        Args: {
          p_actor: string
          p_identifier: string
          p_package: Json
          p_restore: string
        }
        Returns: string
      }
      ai_agent_rebuild_memory_index: {
        Args: { p_actor: string }
        Returns: boolean
      }
      ai_agent_record_turn: {
        Args: {
          p_actor: string
          p_agent: string
          p_config: string
          p_conversation: string
          p_execution: string
          p_input: string
          p_key: string
          p_prompt: string
        }
        Returns: Json
      }
      apply_block_review_decision: {
        Args: {
          p_action: string
          p_actor_id: string
          p_actor_label: string
          p_block_id: string
          p_expected: Json
          p_reason: string
        }
        Returns: Json
      }
      block_learning_acceptance_checks: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      block_learning_context: { Args: { p_job: string }; Returns: Json }
      block_learning_context_v1: { Args: { p_job: string }; Returns: Json }
      block_portfolio_metrics: {
        Args: Record<PropertyKey, never>
        Returns: {
          avg_delta: number
          block_id: string
          observations: number
        }[]
      }
      block_review_metrics: {
        Args: { p_ids: string[]; p_item: string; p_team: string }
        Returns: Json
      }
      can_use_resource: { Args: { p_resource: string }; Returns: boolean }
      claim_block_learning: { Args: { p_plan?: string }; Returns: Json }
      counts_as_followup: {
        Args: { p_plan: string; p_window: number }
        Returns: boolean
      }
      financial_privilege_audit: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      finish_block_learning: {
        Args: {
          p_error?: string
          p_job: string
          p_pause?: boolean
          p_result: Json
          p_status: string
          p_token: string
        }
        Returns: boolean
      }
      has_any_role: { Args: { _user_id: string }; Returns: boolean }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      history_metrics_audit: { Args: Record<PropertyKey, never>; Returns: Json }
      is_sim_row: { Args: { r: Json }; Returns: boolean }
      manage_block_maturity: {
        Args: {
          p_action: string
          p_actor: string
          p_days?: number
          p_ids: string[]
          p_label: string
        }
        Returns: Json
      }
      my_team_financial_attribution: {
        Args: Record<PropertyKey, never>
        Returns: {
          block_id: string
          block_name: string
          impact: number
          is_unattributed: boolean
          share: number
        }[]
      }
      publish_app_config: {
        Args: {
          p_actor: string
          p_payload: Json
          p_restored_from: number
          p_summary: Json
        }
        Returns: number
      }
      ranked_block_portfolio: {
        Args: Record<PropertyKey, never>
        Returns: {
          avg_delta: number
          block_id: string
          observations: number
          performance_rank: number
          protected: boolean
        }[]
      }
      reconcile_block_performance: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      run_readonly_query: { Args: { sql: string }; Returns: Json }
      search_sources: {
        Args: { k?: number; q: string }
        Returns: {
          citation: string
          rank: number
          read_in_full: boolean
          source_id: string
          summary: string
          url: string
        }[]
      }
      signup_team_options: {
        Args: Record<PropertyKey, never>
        Returns: {
          name: string
          team_id: string
        }[]
      }
      start_due_plans: { Args: Record<PropertyKey, never>; Returns: number }
      team_engagement_comparison: {
        Args: { p_base: string; p_follow: string; p_team: string }
        Returns: Json
      }
    }
    Enums: {
      app_role: "manager" | "developer" | "hr" | "employee"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["manager", "developer", "hr", "employee"],
    },
  },
} as const
