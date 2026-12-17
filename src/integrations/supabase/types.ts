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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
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
      assets: {
        Row: {
          archived_at: string | null
          category: string | null
          created_at: string
          created_by: string | null
          entry_date: string
          entry_type: string
          id: string
          name: string
          note: string | null
          paid_amount: number
          supplier_id: string | null
          txn_no: string
          unpaid_amount: number
          value: number
          voided_at: string | null
          wallet_id: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          entry_date?: string
          entry_type: string
          id?: string
          name: string
          note?: string | null
          paid_amount?: number
          supplier_id?: string | null
          txn_no: string
          unpaid_amount?: number
          value: number
          voided_at?: string | null
          wallet_id?: string | null
        }
        Update: {
          archived_at?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          entry_date?: string
          entry_type?: string
          id?: string
          name?: string
          note?: string | null
          paid_amount?: number
          supplier_id?: string | null
          txn_no?: string
          unpaid_amount?: number
          value?: number
          voided_at?: string | null
          wallet_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assets_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assets_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallet_balances"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "assets_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallets"
            referencedColumns: ["id"]
          },
        ]
      }
      business_settings: {
        Row: {
          business_name: string
          currency: string
          id: number
          low_stock_default: number
          ownership_method: string
          reminder_days_ahead: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          business_name?: string
          currency?: string
          id?: number
          low_stock_default?: number
          ownership_method?: string
          reminder_days_ahead?: number
          updated_at?: string
        }
        Update: {
          business_name?: string
          currency?: string
          id?: number
          low_stock_default?: number
          ownership_method?: string
          reminder_days_ahead?: number
          updated_at?: string
        }
        Relationships: []
      }
      commission_entries: {
        Row: {
          amount: number
          created_at: string
          gross_profit: number
          id: string
          order_id: string
          pct: number
          person_id: string
          voided_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          gross_profit: number
          id?: string
          order_id: string
          pct: number
          person_id: string
          voided_at?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          gross_profit?: number
          id?: string
          order_id?: string
          pct?: number
          person_id?: string
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "commission_entries_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "order_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_entries_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_entries_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "commission_people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_entries_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "commission_summary"
            referencedColumns: ["id"]
          },
        ]
      }
      commission_payments: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          pay_date: string
          person_id: string
          txn_no: string
          voided_at: string | null
          wallet_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          pay_date?: string
          person_id: string
          txn_no: string
          voided_at?: string | null
          wallet_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          pay_date?: string
          person_id?: string
          txn_no?: string
          voided_at?: string | null
          wallet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "commission_payments_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "commission_people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_payments_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "commission_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_payments_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallet_balances"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "commission_payments_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallets"
            referencedColumns: ["id"]
          },
        ]
      }
      commission_people: {
        Row: {
          code: string | null
          created_at: string
          id: string
          is_active: boolean
          name: string
          note: string | null
          pct: number
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          note?: string | null
          pct: number
        }
        Update: {
          code?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          note?: string | null
          pct?: number
        }
        Relationships: []
      }
      customers: {
        Row: {
          address: string | null
          archived_at: string | null
          created_at: string
          id: string
          name: string
          note: string | null
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          archived_at?: string | null
          created_at?: string
          id?: string
          name: string
          note?: string | null
          phone?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          archived_at?: string | null
          created_at?: string
          id?: string
          name?: string
          note?: string | null
          phone?: string | null
          updated_at?: string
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
      expense_categories: {
        Row: {
          id: string
          is_active: boolean
          name: string
          sort: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          is_active?: boolean
          name: string
          sort?: number
        }
        Update: {
          id?: string
          is_active?: boolean
          name?: string
          sort?: number
        }
        Relationships: []
      }
      expenses: {
        Row: {
          amount: number
          archived_at: string | null
          attachment_path: string | null
          category: string
          category_id: string | null
          created_at: string
          created_by: string | null
          expense_date: string
          id: string
          note: string | null
          paid: boolean
          payee: string | null
          txn_no: string
          voided_at: string | null
          wallet_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          archived_at?: string | null
          attachment_path?: string | null
          category: string
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          expense_date?: string
          id?: string
          note?: string | null
          paid?: boolean
          payee?: string | null
          txn_no: string
          voided_at?: string | null
          wallet_id?: string | null
        }
        Update: {
          amount?: number
          archived_at?: string | null
          attachment_path?: string | null
          category?: string
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          expense_date?: string
          id?: string
          note?: string | null
          paid?: boolean
          payee?: string | null
          txn_no?: string
          voided_at?: string | null
          wallet_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "expenses_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallet_balances"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "expenses_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallets"
            referencedColumns: ["id"]
          },
        ]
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
      investments: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          entry_type: string
          id: string
          inv_date: string
          note: string | null
          shareholder_id: string
          txn_no: string
          voided_at: string | null
          wallet_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          entry_type: string
          id?: string
          inv_date?: string
          note?: string | null
          shareholder_id: string
          txn_no: string
          voided_at?: string | null
          wallet_id?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          entry_type?: string
          id?: string
          inv_date?: string
          note?: string | null
          shareholder_id?: string
          txn_no?: string
          voided_at?: string | null
          wallet_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "investments_shareholder_id_fkey"
            columns: ["shareholder_id"]
            isOneToOne: false
            referencedRelation: "shareholder_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "investments_shareholder_id_fkey"
            columns: ["shareholder_id"]
            isOneToOne: false
            referencedRelation: "shareholders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "investments_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallet_balances"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "investments_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallets"
            referencedColumns: ["id"]
          },
        ]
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
      opening_receivables: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          customer_id: string | null
          customer_name: string
          due_date: string | null
          id: string
          note: string | null
          phone: string | null
          txn_no: string
          voided_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          customer_name: string
          due_date?: string | null
          id?: string
          note?: string | null
          phone?: string | null
          txn_no: string
          voided_at?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          customer_name?: string
          due_date?: string | null
          id?: string
          note?: string | null
          phone?: string | null
          txn_no?: string
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "opening_receivables_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          id: string
          item_id: string
          order_id: string
          qty: number
          unit_cost: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          item_id: string
          order_id: string
          qty: number
          unit_cost?: number
          unit_price?: number
        }
        Update: {
          id?: string
          item_id?: string
          order_id?: string
          qty?: number
          unit_cost?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_items_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "stock_item_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "stock_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "order_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_other_costs: {
        Row: {
          amount: number
          id: string
          label: string
          order_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          id?: string
          label: string
          order_id: string
        }
        Update: {
          amount?: number
          id?: string
          label?: string
          order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_other_costs_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "order_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_other_costs_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_payments: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          id: string
          kind: string
          note: string | null
          order_id: string
          pay_date: string
          txn_no: string
          voided_at: string | null
          wallet_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          note?: string | null
          order_id: string
          pay_date?: string
          txn_no: string
          voided_at?: string | null
          wallet_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          note?: string | null
          order_id?: string
          pay_date?: string
          txn_no?: string
          voided_at?: string | null
          wallet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "order_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_payments_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallet_balances"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "order_payments_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallets"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          address: string | null
          archived_at: string | null
          cancel_reason: string | null
          cod_courier_amount: number
          collection_mode: string
          commission_pct: number | null
          commission_person_id: string | null
          courier_cost: number
          created_at: string
          created_by: string | null
          customer_id: string | null
          customer_name: string
          delivery_charge: number
          design_cost: number
          heat_press_amount: number
          id: string
          note: string | null
          order_date: string
          order_no: string
          phone: string | null
          printing_cost: number
          restocked: boolean | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          archived_at?: string | null
          cancel_reason?: string | null
          cod_courier_amount?: number
          collection_mode?: string
          commission_pct?: number | null
          commission_person_id?: string | null
          courier_cost?: number
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          customer_name: string
          delivery_charge?: number
          design_cost?: number
          heat_press_amount?: number
          id?: string
          note?: string | null
          order_date?: string
          order_no: string
          phone?: string | null
          printing_cost?: number
          restocked?: boolean | null
          status?: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          archived_at?: string | null
          cancel_reason?: string | null
          cod_courier_amount?: number
          collection_mode?: string
          commission_pct?: number | null
          commission_person_id?: string | null
          courier_cost?: number
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          customer_name?: string
          delivery_charge?: number
          design_cost?: number
          heat_press_amount?: number
          id?: string
          note?: string | null
          order_date?: string
          order_no?: string
          phone?: string | null
          printing_cost?: number
          restocked?: boolean | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_commission_person_id_fkey"
            columns: ["commission_person_id"]
            isOneToOne: false
            referencedRelation: "commission_people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_commission_person_id_fkey"
            columns: ["commission_person_id"]
            isOneToOne: false
            referencedRelation: "commission_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      payable_payments: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          pay_date: string
          payable_id: string
          txn_no: string
          voided_at: string | null
          wallet_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          pay_date?: string
          payable_id: string
          txn_no: string
          voided_at?: string | null
          wallet_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          pay_date?: string
          payable_id?: string
          txn_no?: string
          voided_at?: string | null
          wallet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payable_payments_payable_id_fkey"
            columns: ["payable_id"]
            isOneToOne: false
            referencedRelation: "payables"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payable_payments_payable_id_fkey"
            columns: ["payable_id"]
            isOneToOne: false
            referencedRelation: "payables_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payable_payments_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallet_balances"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "payable_payments_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallets"
            referencedColumns: ["id"]
          },
        ]
      }
      payables: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          due_date: string | null
          id: string
          kind: string
          note: string | null
          party_name: string
          party_type: string
          payable_date: string
          reason: string | null
          ref_id: string | null
          ref_type: string | null
          supplier_id: string | null
          txn_no: string
          voided_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          id?: string
          kind: string
          note?: string | null
          party_name: string
          party_type?: string
          payable_date?: string
          reason?: string | null
          ref_id?: string | null
          ref_type?: string | null
          supplier_id?: string | null
          txn_no: string
          voided_at?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          id?: string
          kind?: string
          note?: string | null
          party_name?: string
          party_type?: string
          payable_date?: string
          reason?: string | null
          ref_id?: string | null
          ref_type?: string | null
          supplier_id?: string | null
          txn_no?: string
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payables_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      receivable_payments: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          opening_receivable_id: string
          pay_date: string
          txn_no: string
          voided_at: string | null
          wallet_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          opening_receivable_id: string
          pay_date?: string
          txn_no: string
          voided_at?: string | null
          wallet_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          opening_receivable_id?: string
          pay_date?: string
          txn_no?: string
          voided_at?: string | null
          wallet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "receivable_payments_opening_receivable_id_fkey"
            columns: ["opening_receivable_id"]
            isOneToOne: false
            referencedRelation: "opening_receivables"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receivable_payments_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallet_balances"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "receivable_payments_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallets"
            referencedColumns: ["id"]
          },
        ]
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
          id: string
          period_start: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data: NonNullable<Json>
          id?: string
          period_start: string
        }
        Update: {
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          period_start?: string
        }
        Relationships: []
      }
      shareholders: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          note: string | null
          ownership_pct: number | null
          shares: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          note?: string | null
          ownership_pct?: number | null
          shares?: number | null
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          note?: string | null
          ownership_pct?: number | null
          shares?: number | null
        }
        Relationships: []
      }
      stock_entries: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string | null
          entry_date: string
          entry_type: string
          id: string
          item_id: string
          note: string | null
          paid_amount: number
          qty: number
          supplier_id: string | null
          total_cost: number
          txn_no: string
          unit_cost: number
          unpaid_amount: number
          voided_at: string | null
          wallet_id: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          entry_date?: string
          entry_type: string
          id?: string
          item_id: string
          note?: string | null
          paid_amount?: number
          qty: number
          supplier_id?: string | null
          total_cost: number
          txn_no: string
          unit_cost: number
          unpaid_amount?: number
          voided_at?: string | null
          wallet_id?: string | null
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          entry_date?: string
          entry_type?: string
          id?: string
          item_id?: string
          note?: string | null
          paid_amount?: number
          qty?: number
          supplier_id?: string | null
          total_cost?: number
          txn_no?: string
          unit_cost?: number
          unpaid_amount?: number
          voided_at?: string | null
          wallet_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_entries_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "stock_item_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_entries_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "stock_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_entries_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_entries_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallet_balances"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "stock_entries_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallets"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_items: {
        Row: {
          archived_at: string | null
          category: string | null
          created_at: string
          id: string
          image_path: string | null
          is_active: boolean
          low_stock_level: number | null
          module: string
          name: string
          note: string | null
          selling_price: number
          sku: string | null
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          category?: string | null
          created_at?: string
          id?: string
          image_path?: string | null
          is_active?: boolean
          low_stock_level?: number | null
          module: string
          name: string
          note?: string | null
          selling_price?: number
          sku?: string | null
          unit?: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          category?: string | null
          created_at?: string
          id?: string
          image_path?: string | null
          is_active?: boolean
          low_stock_level?: number | null
          module?: string
          name?: string
          note?: string | null
          selling_price?: number
          sku?: string | null
          unit?: string
          updated_at?: string
        }
        Relationships: []
      }
      stock_moves: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          item_id: string
          move_date: string
          move_type: string
          note: string | null
          qty: number
          ref_id: string | null
          ref_type: string | null
          reverses: string | null
          value: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          item_id: string
          move_date?: string
          move_type: string
          note?: string | null
          qty: number
          ref_id?: string | null
          ref_type?: string | null
          reverses?: string | null
          value: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          item_id?: string
          move_date?: string
          move_type?: string
          note?: string | null
          qty?: number
          ref_id?: string | null
          ref_type?: string | null
          reverses?: string | null
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "stock_moves_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "stock_item_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_moves_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "stock_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_moves_reverses_fkey"
            columns: ["reverses"]
            isOneToOne: false
            referencedRelation: "stock_moves"
            referencedColumns: ["id"]
          },
        ]
      }
      suppliers: {
        Row: {
          address: string | null
          archived_at: string | null
          created_at: string
          id: string
          name: string
          note: string | null
          phone: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          archived_at?: string | null
          created_at?: string
          id?: string
          name: string
          note?: string | null
          phone?: string | null
        }
        Update: {
          address?: string | null
          archived_at?: string | null
          created_at?: string
          id?: string
          name?: string
          note?: string | null
          phone?: string | null
        }
        Relationships: []
      }
      transfers: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          from_wallet_id: string
          id: string
          note: string | null
          to_wallet_id: string
          transfer_date: string
          txn_no: string
          voided_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          from_wallet_id: string
          id?: string
          note?: string | null
          to_wallet_id: string
          transfer_date?: string
          txn_no: string
          voided_at?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          from_wallet_id?: string
          id?: string
          note?: string | null
          to_wallet_id?: string
          transfer_date?: string
          txn_no?: string
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transfers_from_wallet_id_fkey"
            columns: ["from_wallet_id"]
            isOneToOne: false
            referencedRelation: "wallet_balances"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "transfers_from_wallet_id_fkey"
            columns: ["from_wallet_id"]
            isOneToOne: false
            referencedRelation: "wallets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfers_to_wallet_id_fkey"
            columns: ["to_wallet_id"]
            isOneToOne: false
            referencedRelation: "wallet_balances"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "transfers_to_wallet_id_fkey"
            columns: ["to_wallet_id"]
            isOneToOne: false
            referencedRelation: "wallets"
            referencedColumns: ["id"]
          },
        ]
      }
      txn_counters: {
        Row: {
          last_no: number
          prefix: string
        }
        ComputedFields: never
        Insert: {
          last_no?: number
          prefix: string
        }
        Update: {
          last_no?: number
          prefix?: string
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
      valuation_snapshots: {
        Row: {
          created_at: string
          created_by: string | null
          data: NonNullable<Json>
          id: string
          note: string | null
          shareholders: NonNullable<Json>
          snap_date: string
          source: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          data: NonNullable<Json>
          id?: string
          note?: string | null
          shareholders?: NonNullable<Json>
          snap_date: string
          source?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          data?: NonNullable<Json>
          id?: string
          note?: string | null
          shareholders?: NonNullable<Json>
          snap_date?: string
          source?: string
        }
        Relationships: []
      }
      wallet_txns: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          direction: string
          id: string
          kind: string
          note: string | null
          ref_id: string | null
          ref_type: string | null
          reverses: string | null
          txn_date: string
          txn_no: string
          wallet_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          direction: string
          id?: string
          kind: string
          note?: string | null
          ref_id?: string | null
          ref_type?: string | null
          reverses?: string | null
          txn_date?: string
          txn_no: string
          wallet_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          direction?: string
          id?: string
          kind?: string
          note?: string | null
          ref_id?: string | null
          ref_type?: string | null
          reverses?: string | null
          txn_date?: string
          txn_no?: string
          wallet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallet_txns_reverses_fkey"
            columns: ["reverses"]
            isOneToOne: false
            referencedRelation: "wallet_txns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_txns_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallet_balances"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "wallet_txns_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallets"
            referencedColumns: ["id"]
          },
        ]
      }
      wallets: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          kind: string
          name: string
          opening_balance: number
          sort: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          kind?: string
          name: string
          opening_balance?: number
          sort?: number
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          kind?: string
          name?: string
          opening_balance?: number
          sort?: number
        }
        Relationships: []
      }
    }
    Views: {
      commission_summary: {
        Row: {
          code: string | null
          earned: number | null
          id: string | null
          is_active: boolean | null
          name: string | null
          paid: number | null
          pct: number | null
          remaining: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      order_summary: {
        Row: {
          address: string | null
          archived_at: string | null
          cancel_reason: string | null
          cod_courier_amount: number | null
          cod_held: number | null
          collection_mode: string | null
          commission_amount: number | null
          commission_earned: number | null
          commission_pct: number | null
          commission_person_code: string | null
          commission_person_id: string | null
          commission_person_name: string | null
          courier_cost: number | null
          created_at: string | null
          created_by: string | null
          customer_id: string | null
          customer_name: string | null
          delivery_charge: number | null
          design_cost: number | null
          gross_profit: number | null
          heat_press_amount: number | null
          id: string | null
          is_sale: boolean | null
          net_profit: number | null
          note: string | null
          order_date: string | null
          order_no: string | null
          other_costs: number | null
          payment_status: string | null
          phone: string | null
          printing_cost: number | null
          product_amount: number | null
          product_cost: number | null
          receipts: number | null
          receivable: number | null
          received_total: number | null
          refunds: number | null
          restocked: boolean | null
          settlements: number | null
          status: string | null
          total_cod: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "orders_commission_person_id_fkey"
            columns: ["commission_person_id"]
            isOneToOne: false
            referencedRelation: "commission_people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_commission_person_id_fkey"
            columns: ["commission_person_id"]
            isOneToOne: false
            referencedRelation: "commission_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      payables_summary: {
        Row: {
          amount: number | null
          created_at: string | null
          created_by: string | null
          due_date: string | null
          id: string | null
          kind: string | null
          note: string | null
          party_name: string | null
          party_type: string | null
          payable_date: string | null
          reason: string | null
          ref_id: string | null
          ref_type: string | null
          remaining: number | null
          repaid: number | null
          status: string | null
          supplier_id: string | null
          txn_no: string | null
          voided_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "payables_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      receivables_all: {
        Row: {
          customer_id: string | null
          customer_name: string | null
          due_date: string | null
          entry_date: string | null
          note: string | null
          phone: string | null
          received: number | null
          ref_id: string | null
          reference: string | null
          remaining: number | null
          source: string | null
          status: string | null
          total_due: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      shareholder_summary: {
        Row: {
          capital: number | null
          capital_ratio_pct: number | null
          id: string | null
          name: string | null
          ownership_pct: number | null
          recorded_pct: number | null
          share_pct: number | null
          shares: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      stock_item_summary: {
        Row: {
          archived_at: string | null
          avg_cost: number | null
          category: string | null
          created_at: string | null
          id: string | null
          image_path: string | null
          is_active: boolean | null
          is_low: boolean | null
          low_stock_level: number | null
          module: string | null
          name: string | null
          note: string | null
          qty_new_added: number | null
          qty_old_added: number | null
          qty_on_hand: number | null
          qty_used: number | null
          selling_price: number | null
          sku: string | null
          stock_value: number | null
          unit: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      wallet_balances: {
        Row: {
          balance: number | null
          corrections: number | null
          is_active: boolean | null
          kind: string | null
          money_in: number | null
          money_out: number | null
          name: string | null
          opening_balance: number | null
          transfers_in: number | null
          transfers_out: number | null
          wallet_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      acting_as_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      acting_as_member: { Args: Record<PropertyKey, never>; Returns: boolean }
      add_opening_receivable: {
        Args: {
          _amount: number
          _customer: string
          _due: string
          _name: string
          _note: string
          _phone: string
        }
        Returns: string
      }
      add_payable: {
        Args: {
          _amount: number
          _date: string
          _due?: string
          _party: string
          _reason: string
          _supplier: string
        }
        Returns: string
      }
      adjust_stock: {
        Args: {
          _item: string
          _qty_delta: number
          _reason: string
          _unit_cost?: number
        }
        Returns: string
      }
      archive_record: {
        Args: { _archive?: boolean; _id: string; _table: string }
        Returns: undefined
      }
      business_valuation: { Args: Record<PropertyKey, never>; Returns: Json }
      cancel_order: {
        Args: { _order: string; _reason?: string; _restock: boolean }
        Returns: undefined
      }
      claim_my_invitations: {
        Args: Record<PropertyKey, never>
        Returns: Database["public"]["Enums"]["app_role"][]
      }
      correct_wallet: {
        Args: { _delta: number; _reason: string; _wallet: string }
        Returns: string
      }
      dashboard_summary: { Args: { _year?: number }; Returns: Json }
      edit_asset: {
        Args: {
          _category: string
          _date: string
          _id: string
          _name: string
          _note: string
          _paid?: number
          _supplier?: string
          _supplier_name?: string
          _type: string
          _value: number
          _wallet?: string
        }
        Returns: string
      }
      edit_expense: {
        Args: {
          _amount: number
          _attachment?: string
          _category: string
          _date: string
          _id: string
          _note: string
          _paid: boolean
          _payee?: string
          _wallet: string
        }
        Returns: string
      }
      edit_stock_entry: {
        Args: {
          _date: string
          _id: string
          _item: string
          _note: string
          _paid?: number
          _qty: number
          _supplier?: string
          _supplier_name?: string
          _type: string
          _unit_cost: number
          _wallet?: string
        }
        Returns: string
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      import_opening: {
        Args: { _commit?: boolean; _file_name: string; _payload: Json }
        Returns: Json
      }
      is_member: { Args: { _user_id: string }; Returns: boolean }
      next_txn_id: { Args: { _prefix: string }; Returns: string }
      pay_commission: {
        Args: {
          _amount: number
          _date: string
          _note?: string
          _person: string
          _wallet: string
        }
        Returns: string
      }
      pb_create: {
        Args: {
          _amount: number
          _date: string
          _due?: string
          _kind: string
          _party: string
          _reason: string
          _ref_id: string
          _ref_type: string
          _supplier: string
        }
        Returns: string
      }
      pb_void_ref: {
        Args: { _ref_id: string; _ref_type: string }
        Returns: undefined
      }
      post_asset: {
        Args: {
          _category: string
          _date: string
          _name: string
          _note: string
          _paid?: number
          _supplier?: string
          _supplier_name?: string
          _type: string
          _value: number
          _wallet?: string
        }
        Returns: string
      }
      post_expense: {
        Args: {
          _amount: number
          _attachment?: string
          _category: string
          _date: string
          _note: string
          _paid: boolean
          _payee?: string
          _wallet: string
        }
        Returns: string
      }
      post_investment: {
        Args: {
          _amount: number
          _date: string
          _note?: string
          _shareholder: string
          _type: string
          _wallet: string
        }
        Returns: string
      }
      post_stock_entry: {
        Args: {
          _date: string
          _item: string
          _note: string
          _paid?: number
          _qty: number
          _supplier?: string
          _supplier_name?: string
          _type: string
          _unit_cost: number
          _wallet?: string
        }
        Returns: string
      }
      post_transfer: {
        Args: {
          _amount: number
          _date: string
          _from: string
          _note?: string
          _to: string
        }
        Returns: string
      }
      receive_payment: {
        Args: {
          _amount: number
          _date: string
          _note?: string
          _ref: string
          _source: string
          _wallet: string
        }
        Returns: string
      }
      record_loan: {
        Args: {
          _amount: number
          _date: string
          _due?: string
          _party: string
          _reason: string
          _wallet: string
        }
        Returns: string
      }
      record_order_payment: {
        Args: {
          _amount: number
          _date: string
          _kind: string
          _note?: string
          _order: string
          _wallet: string
        }
        Returns: string
      }
      repay_payable: {
        Args: {
          _amount: number
          _date: string
          _note?: string
          _payable: string
          _wallet: string
        }
        Returns: string
      }
      require_admin: { Args: Record<PropertyKey, never>; Returns: undefined }
      require_member: { Args: Record<PropertyKey, never>; Returns: undefined }
      roll_recurring_reminders: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      save_order: { Args: { _p: Json }; Returns: string }
      settle_purchase: {
        Args: {
          _date: string
          _kind: string
          _paid: number
          _party: string
          _reason: string
          _ref_id: string
          _ref_type: string
          _supplier: string
          _total: number
          _wallet: string
          _wallet_kind: string
        }
        Returns: undefined
      }
      sm_post: {
        Args: {
          _date: string
          _item: string
          _note?: string
          _qty: number
          _ref_id: string
          _ref_type: string
          _type: string
          _value: number
        }
        Returns: string
      }
      sm_reverse_ref: {
        Args: { _reason?: string; _ref_id: string; _ref_type: string }
        Returns: number
      }
      stock_qty_value: {
        Args: { _item: string }
        Returns: Record<string, unknown>
      }
      take_valuation_snapshot: {
        Args: { _note?: string; _source?: string }
        Returns: string
      }
      void_asset: {
        Args: { _id: string; _reason?: string }
        Returns: undefined
      }
      void_commission_payment: {
        Args: { _id: string; _reason?: string }
        Returns: undefined
      }
      void_expense: {
        Args: { _id: string; _reason?: string }
        Returns: undefined
      }
      void_investment: {
        Args: { _id: string; _reason?: string }
        Returns: undefined
      }
      void_order_payment: {
        Args: { _id: string; _reason?: string }
        Returns: undefined
      }
      void_payable: {
        Args: { _id: string; _reason?: string }
        Returns: undefined
      }
      void_payable_payment: {
        Args: { _id: string; _reason?: string }
        Returns: undefined
      }
      void_receivable_payment: {
        Args: { _id: string; _reason?: string }
        Returns: undefined
      }
      void_stock_entry: {
        Args: { _id: string; _reason?: string }
        Returns: undefined
      }
      void_transfer: {
        Args: { _id: string; _reason?: string }
        Returns: undefined
      }
      wt_post: {
        Args: {
          _amount: number
          _date: string
          _dir: string
          _kind: string
          _note: string
          _prefix?: string
          _ref_id: string
          _ref_type: string
          _wallet: string
        }
        Returns: string
      }
      wt_reverse_ref: {
        Args: { _reason?: string; _ref_id: string; _ref_type: string }
        Returns: number
      }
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
