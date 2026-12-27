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
    PostgrestVersion: "14.15"
  }
  public: {
    Tables: {
      _smoke: {
        Row: {
          created_at: string
          id: string
          note: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          note?: string | null
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          note?: string | null
          user_id?: string
        }
        Relationships: []
      }
      collect_run: {
        Row: {
          deal_ym: string
          error_code: string | null
          error_msg: string | null
          fetched_rows: number | null
          finished_at: string | null
          id: number
          inserted_count: number | null
          kind: string
          lawd_cd: string
          page_count: number | null
          started_at: string
          status: string
          total_count: number | null
          unchanged_count: number | null
          updated_count: number | null
        }
        ComputedFields: never
        Insert: {
          deal_ym: string
          error_code?: string | null
          error_msg?: string | null
          fetched_rows?: number | null
          finished_at?: string | null
          id?: never
          inserted_count?: number | null
          kind: string
          lawd_cd: string
          page_count?: number | null
          started_at?: string
          status: string
          total_count?: number | null
          unchanged_count?: number | null
          updated_count?: number | null
        }
        Update: {
          deal_ym?: string
          error_code?: string | null
          error_msg?: string | null
          fetched_rows?: number | null
          finished_at?: string | null
          id?: never
          inserted_count?: number | null
          kind?: string
          lawd_cd?: string
          page_count?: number | null
          started_at?: string
          status?: string
          total_count?: number | null
          unchanged_count?: number | null
          updated_count?: number | null
        }
        Relationships: []
      }
      complex: {
        Row: {
          apt_nm: string
          apt_seq: string
          coord_source: string | null
          first_seen_at: string
          kapt_code: string | null
          kapt_fail_reason: string | null
          kapt_key: string | null
          last_seen_at: string
          lat: number | null
          lon: number | null
          match_source: string | null
          reb_complex_id: string | null
          reb_fail_reason: string | null
          road_key: string | null
          sgg_cd: string
        }
        ComputedFields: never
        Insert: {
          apt_nm: string
          apt_seq: string
          coord_source?: string | null
          first_seen_at?: string
          kapt_code?: string | null
          kapt_fail_reason?: string | null
          kapt_key?: string | null
          last_seen_at?: string
          lat?: number | null
          lon?: number | null
          match_source?: string | null
          reb_complex_id?: string | null
          reb_fail_reason?: string | null
          road_key?: string | null
          sgg_cd: string
        }
        Update: {
          apt_nm?: string
          apt_seq?: string
          coord_source?: string | null
          first_seen_at?: string
          kapt_code?: string | null
          kapt_fail_reason?: string | null
          kapt_key?: string | null
          last_seen_at?: string
          lat?: number | null
          lon?: number | null
          match_source?: string | null
          reb_complex_id?: string | null
          reb_fail_reason?: string | null
          road_key?: string | null
          sgg_cd?: string
        }
        Relationships: [
          {
            foreignKeyName: "complex_reb_complex_id_fkey"
            columns: ["reb_complex_id"]
            isOneToOne: false
            referencedRelation: "reb_complex"
            referencedColumns: ["reb_complex_id"]
          },
        ]
      }
      complex_area: {
        Row: {
          apt_seq: string
          area_status: string
          exclu_use_ar: number
          first_seen_at: string
          group_areas: string | null
          group_id: string | null
          group_label: number | null
          households: number | null
          kapt_area: number | null
          last_seen_at: string
        }
        ComputedFields: never
        Insert: {
          apt_seq: string
          area_status: string
          exclu_use_ar: number
          first_seen_at?: string
          group_areas?: string | null
          group_id?: string | null
          group_label?: number | null
          households?: number | null
          kapt_area?: number | null
          last_seen_at?: string
        }
        Update: {
          apt_seq?: string
          area_status?: string
          exclu_use_ar?: number
          first_seen_at?: string
          group_areas?: string | null
          group_id?: string | null
          group_label?: number | null
          households?: number | null
          kapt_area?: number | null
          last_seen_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "complex_area_apt_seq_fkey"
            columns: ["apt_seq"]
            isOneToOne: false
            referencedRelation: "complex"
            referencedColumns: ["apt_seq"]
          },
          {
            foreignKeyName: "complex_area_apt_seq_fkey"
            columns: ["apt_seq"]
            isOneToOne: false
            referencedRelation: "complex_registry_view"
            referencedColumns: ["apt_seq"]
          },
          {
            foreignKeyName: "complex_area_apt_seq_fkey"
            columns: ["apt_seq"]
            isOneToOne: false
            referencedRelation: "search_group_view"
            referencedColumns: ["apt_seq"]
          },
        ]
      }
      complex_nearest: {
        Row: {
          apt_seq: string
          refreshed_at: string
          school_id: string
          school_m: number
          station_id: string
          station_m: number
        }
        ComputedFields: never
        Insert: {
          apt_seq: string
          refreshed_at: string
          school_id: string
          school_m: number
          station_id: string
          station_m: number
        }
        Update: {
          apt_seq?: string
          refreshed_at?: string
          school_id?: string
          school_m?: number
          station_id?: string
          station_m?: number
        }
        Relationships: [
          {
            foreignKeyName: "complex_nearest_apt_seq_fkey"
            columns: ["apt_seq"]
            isOneToOne: true
            referencedRelation: "complex"
            referencedColumns: ["apt_seq"]
          },
          {
            foreignKeyName: "complex_nearest_apt_seq_fkey"
            columns: ["apt_seq"]
            isOneToOne: true
            referencedRelation: "complex_registry_view"
            referencedColumns: ["apt_seq"]
          },
          {
            foreignKeyName: "complex_nearest_apt_seq_fkey"
            columns: ["apt_seq"]
            isOneToOne: true
            referencedRelation: "search_group_view"
            referencedColumns: ["apt_seq"]
          },
          {
            foreignKeyName: "complex_nearest_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "place"
            referencedColumns: ["place_id"]
          },
          {
            foreignKeyName: "complex_nearest_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "place"
            referencedColumns: ["place_id"]
          },
        ]
      }
      data_as_of: {
        Row: {
          id: boolean
          refreshed_at: string
          trade_last_seen_at: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          refreshed_at: string
          trade_last_seen_at?: string | null
        }
        Update: {
          id?: boolean
          refreshed_at?: string
          trade_last_seen_at?: string | null
        }
        Relationships: []
      }
      deal_change_log: {
        Row: {
          changed_at: string
          changed_fields: string[]
          id: number
          old_row: NonNullable<Json>
          rent_id: number | null
          run_id: number | null
          source_table: string
          trade_id: number | null
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_fields: string[]
          id?: never
          old_row: NonNullable<Json>
          rent_id?: number | null
          run_id?: number | null
          source_table: string
          trade_id?: number | null
        }
        Update: {
          changed_at?: string
          changed_fields?: string[]
          id?: never
          old_row?: NonNullable<Json>
          rent_id?: number | null
          run_id?: number | null
          source_table?: string
          trade_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "deal_change_log_rent_id_fkey"
            columns: ["rent_id"]
            isOneToOne: false
            referencedRelation: "rent"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_change_log_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "collect_count_history"
            referencedColumns: ["run_id"]
          },
          {
            foreignKeyName: "deal_change_log_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "collect_run"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_change_log_trade_id_fkey"
            columns: ["trade_id"]
            isOneToOne: false
            referencedRelation: "trade"
            referencedColumns: ["id"]
          },
        ]
      }
      kapt_info: {
        Row: {
          corridor_type: string | null
          heating_type: string | null
          households: number | null
          kapt_code: string
          kapt_name: string
          loaded_at: string
          parking_count: number | null
        }
        ComputedFields: never
        Insert: {
          corridor_type?: string | null
          heating_type?: string | null
          households?: number | null
          kapt_code: string
          kapt_name: string
          loaded_at?: string
          parking_count?: number | null
        }
        Update: {
          corridor_type?: string | null
          heating_type?: string | null
          households?: number | null
          kapt_code?: string
          kapt_name?: string
          loaded_at?: string
          parking_count?: number | null
        }
        Relationships: []
      }
      place: {
        Row: {
          geog: unknown
          kind: string
          lat: number
          line: string | null
          lon: number
          name: string
          place_id: string
        }
        ComputedFields: never
        Insert: {
          geog?: never
          kind: string
          lat: number
          line?: string | null
          lon: number
          name: string
          place_id: string
        }
        Update: {
          geog?: never
          kind?: string
          lat?: number
          line?: string | null
          lon?: number
          name?: string
          place_id?: string
        }
        Relationships: []
      }
      reb_complex: {
        Row: {
          approval_date: string | null
          first_seen_at: string
          households: number | null
          last_seen_at: string
          reb_complex_id: string
        }
        ComputedFields: never
        Insert: {
          approval_date?: string | null
          first_seen_at?: string
          households?: number | null
          last_seen_at?: string
          reb_complex_id: string
        }
        Update: {
          approval_date?: string | null
          first_seen_at?: string
          households?: number | null
          last_seen_at?: string
          reb_complex_id?: string
        }
        Relationships: []
      }
      rent: {
        Row: {
          apt_nm: string
          apt_seq: string
          build_year: number | null
          contract_term: string | null
          contract_type: string | null
          deal_date: string
          deal_ym: string | null
          deposit: number
          exclu_use_ar: number
          first_seen_at: string
          floor: number
          id: number
          is_current: boolean
          jibun: string | null
          last_seen_at: string
          monthly_rent: number
          pre_deposit: number | null
          pre_monthly_rent: number | null
          road_nm_full: string | null
          sgg_cd: string
          trade_count: number
          umd_nm: string | null
          use_rr_right: string | null
        }
        ComputedFields: never
        Insert: {
          apt_nm: string
          apt_seq: string
          build_year?: number | null
          contract_term?: string | null
          contract_type?: string | null
          deal_date: string
          deal_ym?: never
          deposit: number
          exclu_use_ar: number
          first_seen_at?: string
          floor: number
          id?: never
          is_current?: boolean
          jibun?: string | null
          last_seen_at?: string
          monthly_rent: number
          pre_deposit?: number | null
          pre_monthly_rent?: number | null
          road_nm_full?: string | null
          sgg_cd: string
          trade_count?: number
          umd_nm?: string | null
          use_rr_right?: string | null
        }
        Update: {
          apt_nm?: string
          apt_seq?: string
          build_year?: number | null
          contract_term?: string | null
          contract_type?: string | null
          deal_date?: string
          deal_ym?: never
          deposit?: number
          exclu_use_ar?: number
          first_seen_at?: string
          floor?: number
          id?: never
          is_current?: boolean
          jibun?: string | null
          last_seen_at?: string
          monthly_rent?: number
          pre_deposit?: number | null
          pre_monthly_rent?: number | null
          road_nm_full?: string | null
          sgg_cd?: string
          trade_count?: number
          umd_nm?: string | null
          use_rr_right?: string | null
        }
        Relationships: []
      }
      rent_group_stats: {
        Row: {
          apt_seq: string
          group_id: string
          jeonse_count: number
          ratio_base_deposit: number | null
          refreshed_at: string
          renewal_count: number
          renewal_deposit_avg: number | null
          renewal_pre_deposit_avg: number | null
          window_end_ym: string
          window_start_ym: string
        }
        ComputedFields: never
        Insert: {
          apt_seq: string
          group_id: string
          jeonse_count: number
          ratio_base_deposit?: number | null
          refreshed_at: string
          renewal_count: number
          renewal_deposit_avg?: number | null
          renewal_pre_deposit_avg?: number | null
          window_end_ym: string
          window_start_ym: string
        }
        Update: {
          apt_seq?: string
          group_id?: string
          jeonse_count?: number
          ratio_base_deposit?: number | null
          refreshed_at?: string
          renewal_count?: number
          renewal_deposit_avg?: number | null
          renewal_pre_deposit_avg?: number | null
          window_end_ym?: string
          window_start_ym?: string
        }
        Relationships: [
          {
            foreignKeyName: "rent_group_stats_apt_seq_fkey"
            columns: ["apt_seq"]
            isOneToOne: false
            referencedRelation: "complex"
            referencedColumns: ["apt_seq"]
          },
          {
            foreignKeyName: "rent_group_stats_apt_seq_fkey"
            columns: ["apt_seq"]
            isOneToOne: false
            referencedRelation: "complex_registry_view"
            referencedColumns: ["apt_seq"]
          },
          {
            foreignKeyName: "rent_group_stats_apt_seq_fkey"
            columns: ["apt_seq"]
            isOneToOne: false
            referencedRelation: "search_group_view"
            referencedColumns: ["apt_seq"]
          },
        ]
      }
      saved_complex: {
        Row: {
          apt_seq: string
          created_at: string
          group_id: string | null
          is_example: boolean
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          apt_seq: string
          created_at?: string
          group_id?: string | null
          is_example?: boolean
          id?: string
          user_id?: string
        }
        Update: {
          apt_seq?: string
          created_at?: string
          group_id?: string | null
          is_example?: boolean
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_complex_apt_seq_fkey"
            columns: ["apt_seq"]
            isOneToOne: false
            referencedRelation: "complex"
            referencedColumns: ["apt_seq"]
          },
        ]
      }
      trade: {
        Row: {
          ambiguous_cancel: boolean
          apt_dong: string | null
          apt_nm: string
          apt_seq: string
          build_year: number | null
          buyer_gbn: string | null
          cdeal_day: string | null
          cdeal_type: string | null
          deal_amount: number
          deal_date: string
          deal_ym: string | null
          dealing_gbn: string | null
          estate_agent_sgg_nm: string | null
          exclu_use_ar: number
          first_seen_at: string
          floor: number
          id: number
          is_current: boolean
          jibun: string | null
          land_leasehold_gbn: string | null
          last_seen_at: string
          rgst_date: string | null
          road_nm: string | null
          road_nm_bonbun: string | null
          road_nm_bubun: string | null
          sgg_cd: string
          sler_gbn: string | null
          trade_count: number
          umd_cd: string | null
          umd_nm: string | null
        }
        ComputedFields: never
        Insert: {
          ambiguous_cancel?: boolean
          apt_dong?: string | null
          apt_nm: string
          apt_seq: string
          build_year?: number | null
          buyer_gbn?: string | null
          cdeal_day?: string | null
          cdeal_type?: string | null
          deal_amount: number
          deal_date: string
          deal_ym?: never
          dealing_gbn?: string | null
          estate_agent_sgg_nm?: string | null
          exclu_use_ar: number
          first_seen_at?: string
          floor: number
          id?: never
          is_current?: boolean
          jibun?: string | null
          land_leasehold_gbn?: string | null
          last_seen_at?: string
          rgst_date?: string | null
          road_nm?: string | null
          road_nm_bonbun?: string | null
          road_nm_bubun?: string | null
          sgg_cd: string
          sler_gbn?: string | null
          trade_count?: number
          umd_cd?: string | null
          umd_nm?: string | null
        }
        Update: {
          ambiguous_cancel?: boolean
          apt_dong?: string | null
          apt_nm?: string
          apt_seq?: string
          build_year?: number | null
          buyer_gbn?: string | null
          cdeal_day?: string | null
          cdeal_type?: string | null
          deal_amount?: number
          deal_date?: string
          deal_ym?: never
          dealing_gbn?: string | null
          estate_agent_sgg_nm?: string | null
          exclu_use_ar?: number
          first_seen_at?: string
          floor?: number
          id?: never
          is_current?: boolean
          jibun?: string | null
          land_leasehold_gbn?: string | null
          last_seen_at?: string
          rgst_date?: string | null
          road_nm?: string | null
          road_nm_bonbun?: string | null
          road_nm_bubun?: string | null
          sgg_cd?: string
          sler_gbn?: string | null
          trade_count?: number
          umd_cd?: string | null
          umd_nm?: string | null
        }
        Relationships: []
      }
      trade_complex_stats: {
        Row: {
          approval_date: string | null
          apt_seq: string
          households: number | null
          refreshed_at: string
          turnover_exclusion: string | null
          ungrouped_valid_count: number
          valid_count: number
          window_end_ym: string
          window_start_ym: string
        }
        ComputedFields: never
        Insert: {
          approval_date?: string | null
          apt_seq: string
          households?: number | null
          refreshed_at: string
          turnover_exclusion?: string | null
          ungrouped_valid_count: number
          valid_count: number
          window_end_ym: string
          window_start_ym: string
        }
        Update: {
          approval_date?: string | null
          apt_seq?: string
          households?: number | null
          refreshed_at?: string
          turnover_exclusion?: string | null
          ungrouped_valid_count?: number
          valid_count?: number
          window_end_ym?: string
          window_start_ym?: string
        }
        Relationships: [
          {
            foreignKeyName: "trade_complex_stats_apt_seq_fkey"
            columns: ["apt_seq"]
            isOneToOne: true
            referencedRelation: "complex"
            referencedColumns: ["apt_seq"]
          },
          {
            foreignKeyName: "trade_complex_stats_apt_seq_fkey"
            columns: ["apt_seq"]
            isOneToOne: true
            referencedRelation: "complex_registry_view"
            referencedColumns: ["apt_seq"]
          },
          {
            foreignKeyName: "trade_complex_stats_apt_seq_fkey"
            columns: ["apt_seq"]
            isOneToOne: true
            referencedRelation: "search_group_view"
            referencedColumns: ["apt_seq"]
          },
        ]
      }
      trade_group_stats: {
        Row: {
          apt_seq: string
          excluded_ambiguous: number
          excluded_cancel: number
          excluded_direct: number
          group_id: string
          group_label: number
          last_valid_ym: string | null
          max_price: number | null
          min_price: number | null
          ratio_base_price: number | null
          refreshed_at: string
          valid_count: number
          window_end_ym: string
          window_start_ym: string
        }
        ComputedFields: never
        Insert: {
          apt_seq: string
          excluded_ambiguous: number
          excluded_cancel: number
          excluded_direct: number
          group_id: string
          group_label: number
          last_valid_ym?: string | null
          max_price?: number | null
          min_price?: number | null
          ratio_base_price?: number | null
          refreshed_at: string
          valid_count: number
          window_end_ym: string
          window_start_ym: string
        }
        Update: {
          apt_seq?: string
          excluded_ambiguous?: number
          excluded_cancel?: number
          excluded_direct?: number
          group_id?: string
          group_label?: number
          last_valid_ym?: string | null
          max_price?: number | null
          min_price?: number | null
          ratio_base_price?: number | null
          refreshed_at?: string
          valid_count?: number
          window_end_ym?: string
          window_start_ym?: string
        }
        Relationships: [
          {
            foreignKeyName: "trade_group_stats_apt_seq_fkey"
            columns: ["apt_seq"]
            isOneToOne: false
            referencedRelation: "complex"
            referencedColumns: ["apt_seq"]
          },
          {
            foreignKeyName: "trade_group_stats_apt_seq_fkey"
            columns: ["apt_seq"]
            isOneToOne: false
            referencedRelation: "complex_registry_view"
            referencedColumns: ["apt_seq"]
          },
          {
            foreignKeyName: "trade_group_stats_apt_seq_fkey"
            columns: ["apt_seq"]
            isOneToOne: false
            referencedRelation: "search_group_view"
            referencedColumns: ["apt_seq"]
          },
        ]
      }
      user_budget: {
        Row: {
          as_of: string
          binding_constraint: string
          cash_manwon: number
          loan_manwon: number
          max_price_manwon: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          as_of: string
          binding_constraint: string
          cash_manwon: number
          loan_manwon: number
          max_price_manwon: number
          user_id?: string
        }
        Update: {
          as_of?: string
          binding_constraint?: string
          cash_manwon?: number
          loan_manwon?: number
          max_price_manwon?: number
          user_id?: string
        }
        Relationships: []
      }
      user_viewpoint: {
        Row: {
          chosen_direction: string | null
          q1: string
          q2: string
          q3: string
          q4: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          chosen_direction?: string | null
          q1: string
          q2: string
          q3: string
          q4: string
          user_id?: string
        }
        Update: {
          chosen_direction?: string | null
          q1?: string
          q2?: string
          q3?: string
          q4?: string
          user_id?: string
        }
        Relationships: []
      }
      visit_record: {
        Row: {
          apt_seq: string
          facing: string | null
          floor: number | null
          group_id: string | null
          id: string
          is_example: boolean
          jeonse_agent_count: number | null
          jeonse_listing_count: number | null
          light_level: string | null
          memo: string | null
          nego_manwon: number | null
          next_action: string | null
          noise_level: string | null
          noise_source: string | null
          slope: string | null
          snapshot_data: Json
          stress_answer: string | null
          updated_at: string
          user_id: string
          viewpoint: string
          viewpoint_same: boolean | null
          visited_at: string | null
          weather: string | null
        }
        ComputedFields: never
        Insert: {
          apt_seq: string
          facing?: string | null
          floor?: number | null
          group_id?: string | null
          id?: string
          is_example?: boolean
          jeonse_agent_count?: number | null
          jeonse_listing_count?: number | null
          light_level?: string | null
          memo?: string | null
          nego_manwon?: number | null
          next_action?: string | null
          noise_level?: string | null
          noise_source?: string | null
          slope?: string | null
          snapshot_data: Json
          stress_answer?: string | null
          updated_at?: string
          user_id?: string
          viewpoint: string
          viewpoint_same?: boolean | null
          visited_at?: string | null
          weather?: string | null
        }
        Update: {
          apt_seq?: string
          facing?: string | null
          floor?: number | null
          group_id?: string | null
          id?: string
          is_example?: boolean
          jeonse_agent_count?: number | null
          jeonse_listing_count?: number | null
          light_level?: string | null
          memo?: string | null
          nego_manwon?: number | null
          next_action?: string | null
          noise_level?: string | null
          noise_source?: string | null
          slope?: string | null
          snapshot_data?: Json
          stress_answer?: string | null
          updated_at?: string
          user_id?: string
          viewpoint?: string
          viewpoint_same?: boolean | null
          visited_at?: string | null
          weather?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "visit_record_apt_seq_fkey"
            columns: ["apt_seq"]
            isOneToOne: false
            referencedRelation: "complex"
            referencedColumns: ["apt_seq"]
          },
        ]
      }
    }
    Views: {
      collect_count_history: {
        Row: {
          deal_ym: string | null
          is_first_observation: boolean | null
          kind: string | null
          lawd_cd: string | null
          prev_total_count: number | null
          run_id: number | null
          started_at: string | null
          total_count: number | null
          valid_until: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      complex_area_registry_view: {
        Row: {
          apt_seq: string | null
          exclu_use_ar: number | null
          group_id: string | null
          households: number | null
          reb_shared_count: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "complex_area_apt_seq_fkey"
            columns: ["apt_seq"]
            isOneToOne: false
            referencedRelation: "complex"
            referencedColumns: ["apt_seq"]
          },
          {
            foreignKeyName: "complex_area_apt_seq_fkey"
            columns: ["apt_seq"]
            isOneToOne: false
            referencedRelation: "complex_registry_view"
            referencedColumns: ["apt_seq"]
          },
          {
            foreignKeyName: "complex_area_apt_seq_fkey"
            columns: ["apt_seq"]
            isOneToOne: false
            referencedRelation: "search_group_view"
            referencedColumns: ["apt_seq"]
          },
        ]
      }
      complex_kapt_view: {
        Row: {
          apt_seq: string | null
          corridor_type: string | null
          heating_type: string | null
          households: number | null
          kapt_code: string | null
          kapt_name: string | null
          kapt_shared_count: number | null
          parking_count: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      complex_registry_view: {
        Row: {
          approval_date: string | null
          apt_seq: string | null
          households: number | null
          reb_complex_id: string | null
          reb_shared_count: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "complex_reb_complex_id_fkey"
            columns: ["reb_complex_id"]
            isOneToOne: false
            referencedRelation: "reb_complex"
            referencedColumns: ["reb_complex_id"]
          },
        ]
      }
      group_jeonse_ratio_view: {
        Row: {
          apt_seq: string | null
          group_id: string | null
          jeonse_count: number | null
          jeonse_ratio: number | null
          rent_refreshed_at: string | null
          trade_refreshed_at: string | null
          trade_valid_count: number | null
          window_end_ym: string | null
          window_start_ym: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "trade_group_stats_apt_seq_fkey"
            columns: ["apt_seq"]
            isOneToOne: false
            referencedRelation: "complex"
            referencedColumns: ["apt_seq"]
          },
          {
            foreignKeyName: "trade_group_stats_apt_seq_fkey"
            columns: ["apt_seq"]
            isOneToOne: false
            referencedRelation: "complex_registry_view"
            referencedColumns: ["apt_seq"]
          },
          {
            foreignKeyName: "trade_group_stats_apt_seq_fkey"
            columns: ["apt_seq"]
            isOneToOne: false
            referencedRelation: "search_group_view"
            referencedColumns: ["apt_seq"]
          },
        ]
      }
      search_group_view: {
        Row: {
          apt_nm: string | null
          apt_seq: string | null
          excluded_direct: number | null
          group_id: string | null
          group_label: number | null
          last_valid_ym: string | null
          max_area: number | null
          max_price: number | null
          min_area: number | null
          min_price: number | null
          sgg_cd: string | null
          ungrouped_valid_count: number | null
          valid_count: number | null
          window_end_ym: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      add_example_rows: {
        Args: { p_saved: Json; p_visits: Json }
        Returns: Json
      }
      district_floor_prices: {
        Args: { p_boundary_area: number }
        Returns: {
          above_boundary: number | null
          sgg_cd: string
          up_to_boundary: number | null
        }[]
      }
      refresh_complex_nearest: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      refresh_data_as_of: { Args: Record<PropertyKey, never>; Returns: Json }
      refresh_rent_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      refresh_trade_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      trade_stat_reason: {
        Args: {
          p_ambiguous_cancel: boolean
          p_cdeal_type: string
          p_dealing_gbn: string
          p_is_current: boolean
        }
        Returns: string
      }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
