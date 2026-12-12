export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      activity_log: {
        Row: {
          action: string;
          actor_email: string | null;
          actor_id: string | null;
          created_at: string;
          details: Json;
          entity_id: string | null;
          entity_type: string;
          id: number;
          store_id: string;
          summary: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_email?: string | null;
          actor_id?: string | null;
          created_at?: string;
          details?: Json;
          entity_id?: string | null;
          entity_type: string;
          id?: number;
          store_id: string;
          summary?: string | null;
        };
        Update: {
          action?: string;
          actor_email?: string | null;
          actor_id?: string | null;
          created_at?: string;
          details?: Json;
          entity_id?: string | null;
          entity_type?: string;
          id?: number;
          store_id?: string;
          summary?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "activity_log_store_id_fkey";
            columns: ["store_id"];
            isOneToOne: false;
            referencedRelation: "stores";
            referencedColumns: ["id"];
          },
        ];
      };
      customers: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          notes: string | null;
          phone: string;
          store_id: string;
          tags: string[];
          updated_at: string;
          usual_size: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          notes?: string | null;
          phone: string;
          store_id: string;
          tags?: string[];
          updated_at?: string;
          usual_size?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          notes?: string | null;
          phone?: string;
          store_id?: string;
          tags?: string[];
          updated_at?: string;
          usual_size?: string | null;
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
          color: string;
          created_at: string;
          id: string;
          order_id: string;
          pack: Database["public"]["Enums"]["catalog_pack"] | null;
          pack_count: number | null;
          position: number;
          product_name: string;
          qty: number;
          size: string;
          store_id: string;
          unit_price: number;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          color: string;
          created_at?: string;
          id?: string;
          order_id: string;
          pack?: Database["public"]["Enums"]["catalog_pack"] | null;
          pack_count?: number | null;
          position?: number;
          product_name: string;
          qty: number;
          size: string;
          store_id: string;
          unit_price: number;
          variant_id: string;
        };
        Update: {
          color?: string;
          created_at?: string;
          id?: string;
          order_id?: string;
          pack?: Database["public"]["Enums"]["catalog_pack"] | null;
          pack_count?: number | null;
          position?: number;
          product_name?: string;
          qty?: number;
          size?: string;
          store_id?: string;
          unit_price?: number;
          variant_id?: string;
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
          channel: Database["public"]["Enums"]["order_channel"];
          contact_name: string | null;
          contact_phone: string | null;
          created_at: string;
          customer_id: string | null;
          delivery_fee: number;
          discount: number;
          due_date: string | null;
          id: string;
          number: number;
          paid_amount: number;
          seen_at: string | null;
          status: Database["public"]["Enums"]["order_status"];
          status_changed_at: string;
          store_id: string;
          total: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          channel?: Database["public"]["Enums"]["order_channel"];
          contact_name?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          customer_id?: string | null;
          delivery_fee?: number;
          discount?: number;
          due_date?: string | null;
          id?: string;
          number: number;
          paid_amount?: number;
          seen_at?: string | null;
          status?: Database["public"]["Enums"]["order_status"];
          status_changed_at?: string;
          store_id: string;
          total: number;
          updated_at?: string;
        };
        Update: {
          channel?: Database["public"]["Enums"]["order_channel"];
          contact_name?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          customer_id?: string | null;
          delivery_fee?: number;
          discount?: number;
          due_date?: string | null;
          id?: string;
          number?: number;
          paid_amount?: number;
          seen_at?: string | null;
          status?: Database["public"]["Enums"]["order_status"];
          status_changed_at?: string;
          store_id?: string;
          total?: number;
          updated_at?: string;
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
          amount: number;
          created_at: string;
          id: string;
          method: Database["public"]["Enums"]["payment_method"];
          order_id: string;
          store_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          created_at?: string;
          id?: string;
          method?: Database["public"]["Enums"]["payment_method"];
          order_id: string;
          store_id: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          id?: string;
          method?: Database["public"]["Enums"]["payment_method"];
          order_id?: string;
          store_id?: string;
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
          active: boolean;
          category: string;
          created_at: string;
          id: string;
          name: string;
          photo_url: string | null;
          price: number;
          store_id: string;
          updated_at: string;
          wholesale_price: number | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          category: string;
          created_at?: string;
          id?: string;
          name: string;
          photo_url?: string | null;
          price: number;
          store_id: string;
          updated_at?: string;
          wholesale_price?: number | null;
        };
        Update: {
          active?: boolean;
          category?: string;
          created_at?: string;
          id?: string;
          name?: string;
          photo_url?: string | null;
          price?: number;
          store_id?: string;
          updated_at?: string;
          wholesale_price?: number | null;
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
          catalog_enabled: boolean;
          created_at: string;
          currency: string;
          default_delivery_fee: number;
          locale: string;
          payment_info: string;
          reservation_days: number;
          slug: string | null;
          store_id: string;
          store_name: string;
          updated_at: string;
          whatsapp_phone: string | null;
          whatsapp_template: string;
        };
        ComputedFields: never;
        Insert: {
          catalog_enabled?: boolean;
          created_at?: string;
          currency?: string;
          default_delivery_fee?: number;
          locale?: string;
          payment_info?: string;
          reservation_days?: number;
          slug?: string | null;
          store_id: string;
          store_name: string;
          updated_at?: string;
          whatsapp_phone?: string | null;
          whatsapp_template?: string;
        };
        Update: {
          catalog_enabled?: boolean;
          created_at?: string;
          currency?: string;
          default_delivery_fee?: number;
          locale?: string;
          payment_info?: string;
          reservation_days?: number;
          slug?: string | null;
          store_id?: string;
          store_name?: string;
          updated_at?: string;
          whatsapp_phone?: string | null;
          whatsapp_template?: string;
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
      store_invitations: {
        Row: {
          accepted_at: string | null;
          accepted_by: string | null;
          created_at: string;
          email: string;
          id: string;
          invited_by: string | null;
          revoked_at: string | null;
          role: Database["public"]["Enums"]["member_role"];
          status: Database["public"]["Enums"]["invitation_status"];
          store_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          created_at?: string;
          email: string;
          id?: string;
          invited_by?: string | null;
          revoked_at?: string | null;
          role: Database["public"]["Enums"]["member_role"];
          status?: Database["public"]["Enums"]["invitation_status"];
          store_id: string;
          updated_at?: string;
        };
        Update: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          created_at?: string;
          email?: string;
          id?: string;
          invited_by?: string | null;
          revoked_at?: string | null;
          role?: Database["public"]["Enums"]["member_role"];
          status?: Database["public"]["Enums"]["invitation_status"];
          store_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "store_invitations_store_id_fkey";
            columns: ["store_id"];
            isOneToOne: false;
            referencedRelation: "stores";
            referencedColumns: ["id"];
          },
        ];
      };
      store_members: {
        Row: {
          created_at: string;
          email: string | null;
          invited_by: string | null;
          role: Database["public"]["Enums"]["member_role"];
          status: Database["public"]["Enums"]["member_status"];
          store_id: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email?: string | null;
          invited_by?: string | null;
          role?: Database["public"]["Enums"]["member_role"];
          status?: Database["public"]["Enums"]["member_status"];
          store_id: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          email?: string | null;
          invited_by?: string | null;
          role?: Database["public"]["Enums"]["member_role"];
          status?: Database["public"]["Enums"]["member_status"];
          store_id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "store_members_store_id_fkey";
            columns: ["store_id"];
            isOneToOne: false;
            referencedRelation: "stores";
            referencedColumns: ["id"];
          },
        ];
      };
      stores: {
        Row: {
          created_at: string;
          id: string;
          last_order_number: number;
          timezone: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          last_order_number?: number;
          timezone?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          last_order_number?: number;
          timezone?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      variants: {
        Row: {
          color: string;
          created_at: string;
          id: string;
          price_override: number | null;
          product_id: string;
          size: string;
          stock: number;
          store_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          color: string;
          created_at?: string;
          id?: string;
          price_override?: number | null;
          product_id: string;
          size: string;
          stock?: number;
          store_id: string;
          updated_at?: string;
        };
        Update: {
          color?: string;
          created_at?: string;
          id?: string;
          price_override?: number | null;
          product_id?: string;
          size?: string;
          stock?: number;
          store_id?: string;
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
    Views: {
      [_ in never]: never;
    };
    Functions: {
      add_payment: {
        Args: {
          p_amount: number;
          p_method: Database["public"]["Enums"]["payment_method"];
          p_order_id: string;
        };
        Returns: string;
      };
      accept_invitation: { Args: never; Returns: string | null };
      can_manage_catalog: { Args: { p_store_id: string }; Returns: boolean };
      can_write_store_photo: {
        Args: { p_object_name: string };
        Returns: boolean;
      };
      create_order: {
        Args: { p_input: Json; p_store_id: string };
        Returns: string;
      };
      create_store: {
        Args: {
          p_currency?: string;
          p_locale?: string;
          p_name: string;
          p_timezone?: string;
        };
        Returns: string;
      };
      dashboard_metrics: {
        Args: { p_store_id: string; p_tz?: string };
        Returns: Json;
      };
      import_catalog: {
        Args: { p_products: Json; p_store_id: string; p_variants: Json };
        Returns: Json;
      };
      import_customers: {
        Args: { p_rows: Json; p_store_id: string };
        Returns: Json;
      };
      invite_member: {
        Args: {
          p_email: string;
          p_role: Database["public"]["Enums"]["member_role"];
          p_store_id: string;
        };
        Returns: string;
      };
      is_store_member: { Args: { p_store_id: string }; Returns: boolean };
      is_store_owner: { Args: { p_store_id: string }; Returns: boolean };
      mark_order_seen: { Args: { p_order_id: string }; Returns: string };
      my_access: { Args: never; Returns: Json };
      reactivate_member: {
        Args: { p_store_id: string; p_user_id: string };
        Returns: string;
      };
      remove_member: {
        Args: { p_store_id: string; p_user_id: string };
        Returns: string;
      };
      revoke_invitation: { Args: { p_invitation_id: string }; Returns: string };
      set_member_role: {
        Args: {
          p_role: Database["public"]["Enums"]["member_role"];
          p_store_id: string;
          p_user_id: string;
        };
        Returns: string;
      };
      public_catalog: { Args: { p_slug: string }; Returns: Json };
      set_order_customer: {
        Args: { p_customer_id: string; p_order_id: string };
        Returns: string;
      };
      submit_catalog_request: {
        Args: { p_request: Json; p_slug: string };
        Returns: Json;
      };
      suspend_member: {
        Args: { p_store_id: string; p_user_id: string };
        Returns: string;
      };
      transition_order: {
        Args: {
          p_order_id: string;
          p_to: Database["public"]["Enums"]["order_status"];
        };
        Returns: string;
      };
      update_order: {
        Args: { p_input: Json; p_order_id: string };
        Returns: string;
      };
    };
    Enums: {
      catalog_pack: "unit" | "third" | "half_dozen" | "dozen";
      invitation_status: "pending" | "accepted" | "revoked";
      member_role: "owner" | "seller" | "catalog_manager";
      member_status: "active" | "suspended";
      order_channel:
        | "whatsapp"
        | "instagram"
        | "facebook"
        | "tienda"
        | "catalogo";
      order_status:
        | "inquiry"
        | "quoted"
        | "reserved"
        | "delivered"
        | "cancelled";
      payment_method: "efectivo" | "transferencia" | "pago_movil" | "otro";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      catalog_pack: ["unit", "third", "half_dozen", "dozen"],
      invitation_status: ["pending", "accepted", "revoked"],
      member_role: ["owner", "seller", "catalog_manager"],
      member_status: ["active", "suspended"],
      order_channel: [
        "whatsapp",
        "instagram",
        "facebook",
        "tienda",
        "catalogo",
      ],
      order_status: ["inquiry", "quoted", "reserved", "delivered", "cancelled"],
      payment_method: ["efectivo", "transferencia", "pago_movil", "otro"],
    },
  },
} as const;
