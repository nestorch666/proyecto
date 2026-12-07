export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

// Generado por scripts/gen-db-types.py a partir de supabase/migrations (mismo formato que
// `npm run db:types`, que lo reemplazará cuando haya Docker). No editar a mano.

export type Database = {
  public: {
    Tables: {
      customers: {
        Row: {
          id: string;
          store_id: string;
          name: string;
          phone: string;
          usual_size: string | null;
          tags: string[];
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          store_id: string;
          name: string;
          phone: string;
          usual_size?: string | null;
          tags?: string[];
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          store_id?: string;
          name?: string;
          phone?: string;
          usual_size?: string | null;
          tags?: string[];
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "customers_store_id_fkey";
            columns: ["store_id"];
            isOneToOne: false;
            referencedRelation: "stores";
            referencedColumns: ["id"];
          },
        ];
      };
      order_items: {
        Row: {
          id: string;
          store_id: string;
          order_id: string;
          variant_id: string;
          position: number;
          product_name: string;
          size: string;
          color: string;
          unit_price: number;
          qty: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          store_id: string;
          order_id: string;
          variant_id: string;
          position?: number;
          product_name: string;
          size: string;
          color: string;
          unit_price: number;
          qty: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          store_id?: string;
          order_id?: string;
          variant_id?: string;
          position?: number;
          product_name?: string;
          size?: string;
          color?: string;
          unit_price?: number;
          qty?: number;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_items_store_id_order_id_fkey";
            columns: ["store_id", "order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["store_id", "id"];
          },
          {
            foreignKeyName: "order_items_store_id_variant_id_fkey";
            columns: ["store_id", "variant_id"];
            isOneToOne: false;
            referencedRelation: "variants";
            referencedColumns: ["store_id", "id"];
          },
        ];
      };
      orders: {
        Row: {
          id: string;
          store_id: string;
          number: number;
          customer_id: string | null;
          status: Database["public"]["Enums"]["order_status"];
          channel: Database["public"]["Enums"]["order_channel"];
          delivery_fee: number;
          discount: number;
          total: number;
          paid_amount: number;
          due_date: string | null;
          created_at: string;
          updated_at: string;
          status_changed_at: string;
        };
        Insert: {
          id?: string;
          store_id: string;
          number: number;
          customer_id?: string | null;
          status?: Database["public"]["Enums"]["order_status"];
          channel?: Database["public"]["Enums"]["order_channel"];
          delivery_fee?: number;
          discount?: number;
          total: number;
          paid_amount?: number;
          due_date?: string | null;
          created_at?: string;
          updated_at?: string;
          status_changed_at?: string;
        };
        Update: {
          id?: string;
          store_id?: string;
          number?: number;
          customer_id?: string | null;
          status?: Database["public"]["Enums"]["order_status"];
          channel?: Database["public"]["Enums"]["order_channel"];
          delivery_fee?: number;
          discount?: number;
          total?: number;
          paid_amount?: number;
          due_date?: string | null;
          created_at?: string;
          updated_at?: string;
          status_changed_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "orders_store_id_customer_id_fkey";
            columns: ["store_id", "customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["store_id", "id"];
          },
          {
            foreignKeyName: "orders_store_id_fkey";
            columns: ["store_id"];
            isOneToOne: false;
            referencedRelation: "stores";
            referencedColumns: ["id"];
          },
        ];
      };
      payments: {
        Row: {
          id: string;
          store_id: string;
          order_id: string;
          amount: number;
          method: Database["public"]["Enums"]["payment_method"];
          created_at: string;
        };
        Insert: {
          id?: string;
          store_id: string;
          order_id: string;
          amount: number;
          method?: Database["public"]["Enums"]["payment_method"];
          created_at?: string;
        };
        Update: {
          id?: string;
          store_id?: string;
          order_id?: string;
          amount?: number;
          method?: Database["public"]["Enums"]["payment_method"];
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payments_store_id_order_id_fkey";
            columns: ["store_id", "order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["store_id", "id"];
          },
        ];
      };
      products: {
        Row: {
          id: string;
          store_id: string;
          name: string;
          category: string;
          photo_url: string | null;
          price: number;
          wholesale_price: number | null;
          active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          store_id: string;
          name: string;
          category: string;
          photo_url?: string | null;
          price: number;
          wholesale_price?: number | null;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          store_id?: string;
          name?: string;
          category?: string;
          photo_url?: string | null;
          price?: number;
          wholesale_price?: number | null;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "products_store_id_fkey";
            columns: ["store_id"];
            isOneToOne: false;
            referencedRelation: "stores";
            referencedColumns: ["id"];
          },
        ];
      };
      settings: {
        Row: {
          store_id: string;
          store_name: string;
          currency: string;
          locale: string;
          default_delivery_fee: number;
          whatsapp_template: string;
          reservation_days: number;
          payment_info: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          store_id: string;
          store_name: string;
          currency?: string;
          locale?: string;
          default_delivery_fee?: number;
          whatsapp_template?: string;
          reservation_days?: number;
          payment_info?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          store_id?: string;
          store_name?: string;
          currency?: string;
          locale?: string;
          default_delivery_fee?: number;
          whatsapp_template?: string;
          reservation_days?: number;
          payment_info?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "settings_store_id_fkey";
            columns: ["store_id"];
            isOneToOne: true;
            referencedRelation: "stores";
            referencedColumns: ["id"];
          },
        ];
      };
      store_members: {
        Row: {
          store_id: string;
          user_id: string;
          role: Database["public"]["Enums"]["member_role"];
          created_at: string;
        };
        Insert: {
          store_id: string;
          user_id: string;
          role?: Database["public"]["Enums"]["member_role"];
          created_at?: string;
        };
        Update: {
          store_id?: string;
          user_id?: string;
          role?: Database["public"]["Enums"]["member_role"];
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "store_members_store_id_fkey";
            columns: ["store_id"];
            isOneToOne: false;
            referencedRelation: "stores";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "store_members_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      stores: {
        Row: {
          id: string;
          timezone: string;
          last_order_number: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          timezone?: string;
          last_order_number?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          timezone?: string;
          last_order_number?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      variants: {
        Row: {
          id: string;
          store_id: string;
          product_id: string;
          size: string;
          color: string;
          stock: number;
          price_override: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          store_id: string;
          product_id: string;
          size: string;
          color: string;
          stock?: number;
          price_override?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          store_id?: string;
          product_id?: string;
          size?: string;
          color?: string;
          stock?: number;
          price_override?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "variants_store_id_product_id_fkey";
            columns: ["store_id", "product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["store_id", "id"];
          },
        ];
      };
    };
    Views: { [_ in never]: never };
    Functions: { [_ in never]: never };
    Enums: {
      member_role: "owner" | "seller";
      order_channel: "whatsapp" | "instagram" | "facebook" | "tienda";
      order_status:
        | "inquiry"
        | "quoted"
        | "reserved"
        | "delivered"
        | "cancelled";
      payment_method: "efectivo" | "transferencia" | "pago_movil" | "otro";
    };
    CompositeTypes: { [_ in never]: never };
  };
};

type PublicSchema = Database["public"];

export type Tables<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Row"];
export type TablesInsert<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Insert"];
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Update"];
export type Enums<T extends keyof PublicSchema["Enums"]> =
  PublicSchema["Enums"][T];
