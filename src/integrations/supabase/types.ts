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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      accessory_purchases: {
        Row: {
          archived_at: string | null
          created_at: string
          fingerprint: string | null
          id: string
          item: string
          note: string | null
          paid_from: string | null
          purchase_date: string
          qty: number
          rate: number
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          fingerprint?: string | null
          id?: string
          item: string
          note?: string | null
          paid_from?: string | null
          purchase_date: string
          qty?: number
          rate?: number
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          fingerprint?: string | null
          id?: string
          item?: string
          note?: string | null
          paid_from?: string | null
          purchase_date?: string
          qty?: number
          rate?: number
        }
        Relationships: []
      }
      asset_purchases: {
        Row: {
          archived_at: string | null
          created_at: string
          fingerprint: string | null
          id: string
          item: string
          note: string | null
          paid_from: string | null
          purchase_date: string
          qty: number
          rate: number
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          fingerprint?: string | null
          id?: string
          item: string
          note?: string | null
          paid_from?: string | null
          purchase_date: string
          qty?: number
          rate?: number
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          fingerprint?: string | null
          id?: string
          item?: string
          note?: string | null
          paid_from?: string | null
          purchase_date?: string
          qty?: number
          rate?: number
        }
        Relationships: []
      }
      business_settings: {
        Row: {
          accessories_opening: number
          assets_opening: number
          id: number
          inventory_opening: number
          payable_opening: number
          prior_net_profit: number
          receivable_opening: number
          reminder_days_ahead: number
          report_day: number
          report_frequency: string
          start_month: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accessories_opening?: number
          assets_opening?: number
          id?: number
          inventory_opening?: number
          payable_opening?: number
          prior_net_profit?: number
          receivable_opening?: number
          reminder_days_ahead?: number
          report_day?: number
          report_frequency?: string
          start_month?: string
          updated_at?: string
        }
        Update: {
          accessories_opening?: number
          assets_opening?: number
          id?: number
          inventory_opening?: number
          payable_opening?: number
          prior_net_profit?: number
          receivable_opening?: number
          reminder_days_ahead?: number
          report_day?: number
          report_frequency?: string
          start_month?: string
          updated_at?: string
        }
        Relationships: []
      }
      capital_log: {
        Row: {
          amount: number
          created_at: string
          entry_date: string
          entry_type: string
          fingerprint: string | null
          id: string
          note: string | null
          shareholder: string
          wallet: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string
          entry_date: string
          entry_type: string
          fingerprint?: string | null
          id?: string
          note?: string | null
          shareholder: string
          wallet?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          entry_date?: string
          entry_type?: string
          fingerprint?: string | null
          id?: string
          note?: string | null
          shareholder?: string
          wallet?: string | null
        }
        Relationships: []
      }
      documents: {
        Row: {
          category: string
          created_at: string
          id: string
          linked_ref: string | null
          linked_type: string | null
          mime_type: string | null
          name: string
          size_bytes: number | null
          storage_path: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          id?: string
          linked_ref?: string | null
          linked_type?: string | null
          mime_type?: string | null
          name: string
          size_bytes?: number | null
          storage_path: string
          uploaded_by?: string | null
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          linked_ref?: string | null
          linked_type?: string | null
          mime_type?: string | null
          name?: string
          size_bytes?: number | null
          storage_path?: string
          uploaded_by?: string | null
        }
        Relationships: []
      }
      dues: {
        Row: {
          amount: number
          created_at: string
          due_created: string
          due_date: string | null
          due_type: string
          fingerprint: string | null
          id: string
          money_moved: boolean
          person: string
          reason: string | null
          settled: number
          wallet: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string
          due_created: string
          due_date?: string | null
          due_type: string
          fingerprint?: string | null
          id?: string
          money_moved?: boolean
          person: string
          reason?: string | null
          settled?: number
          wallet?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          due_created?: string
          due_date?: string | null
          due_type?: string
          fingerprint?: string | null
          id?: string
          money_moved?: boolean
          person?: string
          reason?: string | null
          settled?: number
          wallet?: string | null
        }
        Relationships: []
      }
      expense_categories: {
        Row: {
          id: string
          name: string
          sort: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
          sort?: number
        }
        Update: {
          id?: string
          name?: string
          sort?: number
        }
        Relationships: []
      }
      fixed_assets: {
        Row: {
          accumulated_depreciation: number
          asset_code: string
          category: string | null
          created_at: string
          depreciation_method: string
          depreciation_rate: number | null
          disposal_proceeds: number | null
          disposed_on: string | null
          id: string
          is_opening: boolean
          name: string
          note: string | null
          original_cost: number
          payment_account: string | null
          purchase_date: string
          quantity: number
          salvage_value: number
          status: string
          supplier: string | null
          updated_at: string
          useful_life_years: number | null
        }
        ComputedFields: never
        Insert: {
          accumulated_depreciation?: number
          asset_code: string
          category?: string | null
          created_at?: string
          depreciation_method?: string
          depreciation_rate?: number | null
          disposal_proceeds?: number | null
          disposed_on?: string | null
          id?: string
          is_opening?: boolean
          name: string
          note?: string | null
          original_cost: number
          payment_account?: string | null
          purchase_date: string
          quantity?: number
          salvage_value?: number
          status?: string
          supplier?: string | null
          updated_at?: string
          useful_life_years?: number | null
        }
        Update: {
          accumulated_depreciation?: number
          asset_code?: string
          category?: string | null
          created_at?: string
          depreciation_method?: string
          depreciation_rate?: number | null
          disposal_proceeds?: number | null
          disposed_on?: string | null
          id?: string
          is_opening?: boolean
          name?: string
          note?: string | null
          original_cost?: number
          payment_account?: string | null
          purchase_date?: string
          quantity?: number
          salvage_value?: number
          status?: string
          supplier?: string | null
          updated_at?: string
          useful_life_years?: number | null
        }
        Relationships: []
      }
      asset_depreciation: {
        Row: {
          accumulated_after: number
          amount: number
          asset_id: string
          created_at: string
          id: string
          ledger_entry_id: string | null
          period_month: string
        }
        ComputedFields: never
        Insert: {
          accumulated_after: number
          amount: number
          asset_id: string
          created_at?: string
          id?: string
          ledger_entry_id?: string | null
          period_month: string
        }
        Update: {
          accumulated_after?: number
          amount?: number
          asset_id?: string
          created_at?: string
          id?: string
          ledger_entry_id?: string | null
          period_month?: string
        }
        Relationships: []
      }
      dtf_types: {
        Row: {
          id: string
          name: string
          sort: number
          is_active: boolean
          created_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
          sort?: number
          is_active?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          name?: string
          sort?: number
          is_active?: boolean
          created_at?: string
        }
        Relationships: []
      }
      dtf_batches: {
        Row: {
          id: string
          batch_code: string
          purchase_date: string
          total_meters: number
          total_amount: number
          credit_account: string
          is_opening: boolean
          supplier: string | null
          note: string | null
          ledger_entry_id: string | null
          created_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          batch_code: string
          purchase_date: string
          total_meters?: number
          total_amount: number
          credit_account: string
          is_opening?: boolean
          supplier?: string | null
          note?: string | null
          ledger_entry_id?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          batch_code?: string
          purchase_date?: string
          total_meters?: number
          total_amount?: number
          credit_account?: string
          is_opening?: boolean
          supplier?: string | null
          note?: string | null
          ledger_entry_id?: string | null
          created_at?: string
        }
        Relationships: []
      }
      dtf_batch_lines: {
        Row: {
          id: string
          batch_id: string
          dtf_type_id: string
          quantity: number
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          batch_id: string
          dtf_type_id: string
          quantity: number
          unit_cost: number
        }
        Update: {
          id?: string
          batch_id?: string
          dtf_type_id?: string
          quantity?: number
          unit_cost?: number
        }
        Relationships: []
      }
      dtf_usage: {
        Row: {
          id: string
          usage_date: string
          dtf_type_id: string
          quantity: number
          cost_per_piece: number
          cost_amount: number
          production_ref: string | null
          ledger_entry_id: string | null
          created_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          usage_date: string
          dtf_type_id: string
          quantity: number
          cost_per_piece: number
          cost_amount: number
          production_ref?: string | null
          ledger_entry_id?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          usage_date?: string
          dtf_type_id?: string
          quantity?: number
          cost_per_piece?: number
          cost_amount?: number
          production_ref?: string | null
          ledger_entry_id?: string | null
          created_at?: string
        }
        Relationships: []
      }
      dtf_sales: {
        Row: {
          id: string
          sale_date: string
          customer: string | null
          dtf_type_id: string
          quantity: number
          unit_cost: number
          selling_price: number
          revenue: number
          cogs: number
          paid: boolean
          paid_account: string | null
          ledger_entry_id: string | null
          created_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          sale_date: string
          customer?: string | null
          dtf_type_id: string
          quantity: number
          unit_cost: number
          selling_price: number
          revenue: number
          cogs: number
          paid?: boolean
          paid_account?: string | null
          ledger_entry_id?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          sale_date?: string
          customer?: string | null
          dtf_type_id?: string
          quantity?: number
          unit_cost?: number
          selling_price?: number
          revenue?: number
          cogs?: number
          paid?: boolean
          paid_account?: string | null
          ledger_entry_id?: string | null
          created_at?: string
        }
        Relationships: []
      }
      formula_versions: {
        Row: {
          id: string
          formula_key: string
          version: number
          params: Json
          reason: string
          changed_by: string | null
          changed_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          formula_key: string
          version: number
          params: Json
          reason: string
          changed_by?: string | null
          changed_at?: string
        }
        Update: {
          formula_key?: string
          version?: number
          params?: Json
          reason?: string
          changed_at?: string
        }
        Relationships: []
      }
      expenses: {
        Row: {
          amount: number
          category: string
          created_at: string
          description: string | null
          expense_date: string
          fingerprint: string | null
          id: string
          paid_from: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          category: string
          created_at?: string
          description?: string | null
          expense_date: string
          fingerprint?: string | null
          id?: string
          paid_from?: string | null
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          description?: string | null
          expense_date?: string
          fingerprint?: string | null
          id?: string
          paid_from?: string | null
        }
        Relationships: []
      }
      import_logs: {
        Row: {
          created_at: string
          file_name: string
          id: string
          imported_by: string | null
          inserted: number
          issues: NonNullable<Json>
          skipped: number
          summary: NonNullable<Json>
          updated: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          id?: string
          imported_by?: string | null
          inserted?: number
          issues?: NonNullable<Json>
          skipped?: number
          summary?: NonNullable<Json>
          updated?: number
        }
        Update: {
          created_at?: string
          file_name?: string
          id?: string
          imported_by?: string | null
          inserted?: number
          issues?: NonNullable<Json>
          skipped?: number
          summary?: NonNullable<Json>
          updated?: number
        }
        Relationships: []
      }
      inventory_purchases: {
        Row: {
          archived_at: string | null
          product_id: string | null
          amount: number
          created_at: string
          fingerprint: string | null
          id: string
          note: string | null
          paid_from: string | null
          pieces: number
          product_name: string
          purchase_date: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          product_id?: string | null
          amount?: number
          created_at?: string
          fingerprint?: string | null
          id?: string
          note?: string | null
          paid_from?: string | null
          pieces?: number
          product_name: string
          purchase_date: string
        }
        Update: {
          archived_at?: string | null
          product_id?: string | null
          amount?: number
          created_at?: string
          fingerprint?: string | null
          id?: string
          note?: string | null
          paid_from?: string | null
          pieces?: number
          product_name?: string
          purchase_date?: string
        }
        Relationships: []
      }
      invitations: {
        Row: {
          created_at: string
          email: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          used_at?: string | null
        }
        Relationships: []
      }
      orders: {
        Row: {
          archived_at: string | null
          product_id: string | null
          address: string | null
          boosting_cost: number
          courier_cost: number
          created_at: string
          customer_name: string | null
          delivery_charge: number
          design_cost: number
          id: string
          order_date: string
          order_no: string
          other_cost: number
          packaging_cost: number
          payment_received: boolean
          phone: string | null
          product_name: string
          qty: number
          status: string
          unit_price: number
          updated_at: string
          wallet: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          product_id?: string | null
          address?: string | null
          boosting_cost?: number
          courier_cost?: number
          created_at?: string
          customer_name?: string | null
          delivery_charge?: number
          design_cost?: number
          id?: string
          order_date: string
          order_no: string
          other_cost?: number
          packaging_cost?: number
          payment_received?: boolean
          phone?: string | null
          product_name: string
          qty?: number
          status?: string
          unit_price?: number
          updated_at?: string
          wallet?: string | null
        }
        Update: {
          archived_at?: string | null
          product_id?: string | null
          address?: string | null
          boosting_cost?: number
          courier_cost?: number
          created_at?: string
          customer_name?: string | null
          delivery_charge?: number
          design_cost?: number
          id?: string
          order_date?: string
          order_no?: string
          other_cost?: number
          packaging_cost?: number
          payment_received?: boolean
          phone?: string | null
          product_name?: string
          qty?: number
          status?: string
          unit_price?: number
          updated_at?: string
          wallet?: string | null
        }
        Relationships: []
      }
      products: {
        Row: {
          image_path: string | null
          category: string | null
          created_at: string
          earlier_investment: number | null
          id: string
          name: string
          old_cost: number | null
          sku: string | null
          usual_price: number | null
        }
        ComputedFields: never
        Insert: {
          image_path?: string | null
          category?: string | null
          created_at?: string
          earlier_investment?: number | null
          id?: string
          name: string
          old_cost?: number | null
          sku?: string | null
          usual_price?: number | null
        }
        Update: {
          image_path?: string | null
          category?: string | null
          created_at?: string
          earlier_investment?: number | null
          id?: string
          name?: string
          old_cost?: number | null
          sku?: string | null
          usual_price?: number | null
        }
        Relationships: []
      }
      reminders: {
        Row: {
          category: string
          created_at: string
          done: boolean
          id: string
          note: string | null
          recurrence: string
          remind_date: string
          title: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          done?: boolean
          id?: string
          note?: string | null
          recurrence?: string
          remind_date: string
          title: string
        }
        Update: {
          category?: string
          created_at?: string
          done?: boolean
          id?: string
          note?: string | null
          recurrence?: string
          remind_date?: string
          title?: string
        }
        Relationships: []
      }
      report_snapshots: {
        Row: {
          created_at: string
          data: NonNullable<Json>
          frequency: string
          id: string
          period_start: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data: NonNullable<Json>
          frequency?: string
          id?: string
          period_start: string
        }
        Update: {
          created_at?: string
          data?: NonNullable<Json>
          frequency?: string
          id?: string
          period_start?: string
        }
        Relationships: []
      }
      share_transactions: {
        Row: {
          amount: number | null
          capital_log_id: string | null
          created_at: string
          created_by: string | null
          currency: string
          from_shareholder_id: string | null
          id: string
          investment_type: string | null
          note: string | null
          pre_money_valuation: number | null
          price_per_share: number | null
          reference: string | null
          request_id: string | null
          reversed_at: string | null
          reversed_by: string | null
          reverses_id: string | null
          shares: number
          status: string
          to_shareholder_id: string | null
          tx_date: string
          tx_type: string
          wallet: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          capital_log_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          from_shareholder_id?: string | null
          id?: string
          investment_type?: string | null
          note?: string | null
          pre_money_valuation?: number | null
          price_per_share?: number | null
          reference?: string | null
          request_id?: string | null
          reversed_at?: string | null
          reversed_by?: string | null
          reverses_id?: string | null
          shares: number
          status?: string
          to_shareholder_id?: string | null
          tx_date: string
          tx_type: string
          wallet?: string | null
        }
        Update: {
          amount?: number | null
          capital_log_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          from_shareholder_id?: string | null
          id?: string
          investment_type?: string | null
          note?: string | null
          pre_money_valuation?: number | null
          price_per_share?: number | null
          reference?: string | null
          request_id?: string | null
          reversed_at?: string | null
          reversed_by?: string | null
          reverses_id?: string | null
          shares?: number
          status?: string
          to_shareholder_id?: string | null
          tx_date?: string
          tx_type?: string
          wallet?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "share_transactions_from_shareholder_id_fkey"
            columns: ["from_shareholder_id"]
            isOneToOne: false
            referencedRelation: "shareholders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "share_transactions_reverses_id_fkey"
            columns: ["reverses_id"]
            isOneToOne: false
            referencedRelation: "share_transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "share_transactions_to_shareholder_id_fkey"
            columns: ["to_shareholder_id"]
            isOneToOne: false
            referencedRelation: "shareholders"
            referencedColumns: ["id"]
          },
        ]
      }
      shareholders: {
        Row: {
          active: boolean
          created_at: string
          email: string | null
          id: string
          initial_investment: number
          joined_on: string | null
          name: string
          phone: string | null
          share_pct: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          email?: string | null
          id?: string
          initial_investment?: number
          joined_on?: string | null
          name: string
          phone?: string | null
          share_pct?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          email?: string | null
          id?: string
          initial_investment?: number
          joined_on?: string | null
          name?: string
          phone?: string | null
          share_pct?: number
        }
        Relationships: []
      }
      suppliers: {
        Row: {
          address: string | null
          created_at: string
          email: string | null
          id: string
          name: string
          note: string | null
          phone: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name: string
          note?: string | null
          phone?: string | null
        }
        Update: {
          address?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          note?: string | null
          phone?: string | null
        }
        Relationships: []
      }
      activity_log: {
        Row: {
          action: string
          actor_email: string | null
          actor_id: string | null
          created_at: string
          id: string
          new_data: Json | null
          old_data: Json | null
          record_id: string | null
          table_name: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_email?: string | null
          actor_id?: string | null
          created_at?: string
          id?: string
          new_data?: Json | null
          old_data?: Json | null
          record_id?: string | null
          table_name: string
        }
        Update: {
          action?: string
          actor_email?: string | null
          actor_id?: string | null
          created_at?: string
          id?: string
          new_data?: Json | null
          old_data?: Json | null
          record_id?: string | null
          table_name?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      valuation_items: {
        Row: {
          amount: number
          category: string
          created_at: string
          created_by: string | null
          currency: string
          description: string
          effective_date: string
          id: string
          kind: string
          note: string | null
          reference: string | null
          status: string
          updated_at: string
          updated_by: string | null
          valuation_basis: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          category: string
          created_at?: string
          created_by?: string | null
          currency?: string
          description: string
          effective_date?: string
          id?: string
          kind: string
          note?: string | null
          reference?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          valuation_basis?: string
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          description?: string
          effective_date?: string
          id?: string
          kind?: string
          note?: string | null
          reference?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          valuation_basis?: string
        }
        Relationships: []
      }
      valuation_snapshots: {
        Row: {
          breakdown: NonNullable<Json>
          created_at: string
          created_by: string | null
          currency: string
          id: string
          method: string
          net_valuation: number
          note: string | null
          ownership: NonNullable<Json>
          snapshot_at: string
          source: string
          source_ref: string | null
          total_assets: number
          total_liabilities: number
          total_shares: number
          value_per_share: number | null
        }
        ComputedFields: never
        Insert: {
          breakdown?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          method?: string
          net_valuation: number
          note?: string | null
          ownership?: NonNullable<Json>
          snapshot_at?: string
          source: string
          source_ref?: string | null
          total_assets: number
          total_liabilities: number
          total_shares: number
          value_per_share?: number | null
        }
        Update: {
          breakdown?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          method?: string
          net_valuation?: number
          note?: string | null
          ownership?: NonNullable<Json>
          snapshot_at?: string
          source?: string
          source_ref?: string | null
          total_assets?: number
          total_liabilities?: number
          total_shares?: number
          value_per_share?: number | null
        }
        Relationships: []
      }
      wallets: {
        Row: {
          correction: number
          created_at: string
          id: string
          name: string
          sort: number
          starting_balance: number
        }
        ComputedFields: never
        Insert: {
          correction?: number
          created_at?: string
          id?: string
          name: string
          sort?: number
          starting_balance?: number
        }
        Update: {
          correction?: number
          created_at?: string
          id?: string
          name?: string
          sort?: number
          starting_balance?: number
        }
        Relationships: []
      }
    }
    Views: {
      ledger_account_balances: {
        Row: {
          account_type: string | null
          code: string | null
          name: string | null
          net_debit: number | null
          total_credit: number | null
          total_debit: number | null
        }
        Relationships: []
      }
      ledger_trial_balance: {
        Row: {
          is_balanced: boolean | null
          total_credit: number | null
          total_debit: number | null
        }
        Relationships: []
      }
      dtf_stock: {
        Row: {
          dtf_type_id: string | null
          name: string | null
          quantity: number | null
          value: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      save_formula_version: {
        Args: { _key: string; _params: Json; _reason: string }
        Returns: number
      }
      restore_formula_default: {
        Args: { _key: string; _reason: string }
        Returns: number
      }
      current_formula: {
        Args: { _key: string }
        Returns: Json
      }
      dtf_adjust: {
        Args: { _type: string; _date: string; _quantity: number; _unit_cost: number | null; _is_opening: boolean; _note: string | null }
        Returns: string
      }
      record_fund_transfer: {
        Args: { _from: string; _to: string; _amount: number; _date: string; _note: string | null }
        Returns: string
      }
      reverse_fund_transfer: {
        Args: { _id: string; _reason: string }
        Returns: undefined
      }
      settle_payable: {
        Args: { _payable: string; _amount: number; _paid_on: string; _account: string; _party: string | null; _note: string | null }
        Returns: string
      }
      record_dtf_batch: {
        Args: { _batch_code: string; _date: string; _total_meters: number; _total_amount: number; _credit_account: string; _is_opening: boolean; _supplier: string | null; _note: string | null; _lines: Json }
        Returns: string
      }
      post_dtf_usage: {
        Args: { _type: string; _quantity: number; _cost_per_piece: number | null; _date: string; _production_ref: string | null }
        Returns: string
      }
      post_dtf_sale: {
        Args: { _type: string; _quantity: number; _unit_cost: number | null; _selling_price: number; _date: string; _customer: string | null; _paid: boolean; _paid_account: string | null }
        Returns: string
      }
      post_asset_depreciation: {
        Args: { _amount: number; _asset_id: string; _period: string }
        Returns: string
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      import_workbook: {
        Args: { _file_name: string; _payload: Json }
        Returns: Json
      }
      is_member: { Args: { _user_id: string }; Returns: boolean }
      record_share_transaction: { Args: { _p: Json }; Returns: string }
      reverse_share_transaction: {
        Args: { _id: string; _reason: string }
        Returns: string
      }
      roll_recurring_reminders: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      run_monthly_automation: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      setup_opening_shares: {
        Args: { _date: string; _rows: Json }
        Returns: number
      }
      share_balance: { Args: { _sid: string }; Returns: number }
      sync_share_pct: { Args: Record<PropertyKey, never>; Returns: undefined }
    }
    Enums: {
      app_role: "admin" | "staff"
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
      app_role: ["admin", "staff"],
    },
  },
} as const
