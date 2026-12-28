
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "customers": {
                  Row: {
                    "address": string,"created_at": string,"email": string | null,"full_name": string,"id": string,"identification": string,"phone": string | null,"search_text": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address": string,"created_at"?: string,"email"?: string | null,"full_name": string,"id"?: string,"identification": string,"phone"?: string | null,"search_text"?: never,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string,"created_at"?: string,"email"?: string | null,"full_name"?: string,"id"?: string,"identification"?: string,"phone"?: string | null,"search_text"?: never,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"inventory_levels": {
                  Row: {
                    "on_hand": number,"reserved": number,"updated_at": string,"variant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "on_hand"?: number,"reserved"?: number,"updated_at"?: string,"variant_id": string
                  }
                  Update: {
                    "on_hand"?: number,"reserved"?: number,"updated_at"?: string,"variant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "inventory_levels_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: true
      referencedRelation: "product_variants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inventory_levels_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: true
      referencedRelation: "variant_catalog"
      referencedColumns: ["variant_id"]
    }
                  ]
                },"inventory_movements": {
                  Row: {
                    "created_at": string,"created_by": string,"id": number,"on_hand_after": number,"quantity": number,"reason": string | null,"request_id": string | null,"return_id": string | null,"sale_id": string | null,"type": Database["public"]['Enums']["movement_type"],"variant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by": string,"id"?: never,"on_hand_after": number,"quantity": number,"reason"?: string | null,"request_id"?: string | null,"return_id"?: string | null,"sale_id"?: string | null,"type": Database["public"]['Enums']["movement_type"],"variant_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"id"?: never,"on_hand_after"?: number,"quantity"?: number,"reason"?: string | null,"request_id"?: string | null,"return_id"?: string | null,"sale_id"?: string | null,"type"?: Database["public"]['Enums']["movement_type"],"variant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "inventory_movements_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inventory_movements_return_id_fkey"
      columns: ["return_id"]
isOneToOne: false
      referencedRelation: "sale_returns"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inventory_movements_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "sales"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inventory_movements_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "sales_list"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inventory_movements_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "product_variants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inventory_movements_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "variant_catalog"
      referencedColumns: ["variant_id"]
    }
                  ]
                },"product_images": {
                  Row: {
                    "id": string,"path": string,"position": number,"product_id": string,"variant_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"path": string,"position": number,"product_id": string,"variant_id"?: string | null
                  }
                  Update: {
                    "id"?: string,"path"?: string,"position"?: number,"product_id"?: string,"variant_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_images_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "product_images_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "variant_catalog"
      referencedColumns: ["product_id"]
    },{
      foreignKeyName: "product_images_variant_id_product_id_fkey"
      columns: ["variant_id","product_id"]
isOneToOne: false
      referencedRelation: "product_variants"
      referencedColumns: ["id","product_id"]
    }
                  ]
                },"product_option_values": {
                  Row: {
                    "id": string,"option_id": string,"position": number,"value": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"option_id": string,"position": number,"value": string
                  }
                  Update: {
                    "id"?: string,"option_id"?: string,"position"?: number,"value"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_option_values_option_id_fkey"
      columns: ["option_id"]
isOneToOne: false
      referencedRelation: "product_options"
      referencedColumns: ["id"]
    }
                  ]
                },"product_options": {
                  Row: {
                    "id": string,"name": string,"position": number,"product_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"name": string,"position": number,"product_id": string
                  }
                  Update: {
                    "id"?: string,"name"?: string,"position"?: number,"product_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_options_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "product_options_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "variant_catalog"
      referencedColumns: ["product_id"]
    }
                  ]
                },"product_variants": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"position": number,"price_cents": number,"product_id": string,"search_text": string,"sku": string,"status": Database["public"]['Enums']["catalog_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"position": number,"price_cents": number,"product_id": string,"search_text"?: never,"sku": string,"status"?: Database["public"]['Enums']["catalog_status"],"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"position"?: number,"price_cents"?: number,"product_id"?: string,"search_text"?: never,"sku"?: string,"status"?: Database["public"]['Enums']["catalog_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_variants_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "product_variants_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "variant_catalog"
      referencedColumns: ["product_id"]
    }
                  ]
                },"products": {
                  Row: {
                    "created_at": string,"description": string | null,"id": string,"name": string,"search_text": string,"sku": string,"status": Database["public"]['Enums']["catalog_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string | null,"id"?: string,"name": string,"search_text"?: never,"sku": string,"status"?: Database["public"]['Enums']["catalog_status"],"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"description"?: string | null,"id"?: string,"name"?: string,"search_text"?: never,"sku"?: string,"status"?: Database["public"]['Enums']["catalog_status"],"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"email": string,"full_name": string,"id": string,"is_active": boolean,"must_change_password": boolean,"role": Database["public"]['Enums']["app_role"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email": string,"full_name": string,"id": string,"is_active"?: boolean,"must_change_password"?: boolean,"role"?: Database["public"]['Enums']["app_role"],"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string,"full_name"?: string,"id"?: string,"is_active"?: boolean,"must_change_password"?: boolean,"role"?: Database["public"]['Enums']["app_role"],"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"sale_item_costs": {
                  Row: {
                    "is_estimated": boolean,"sale_item_id": string,"unit_cost_cents": number,"vat_bp": number
                  }
                  ComputedFields: never
                  Insert: {
                    "is_estimated"?: boolean,"sale_item_id": string,"unit_cost_cents": number,"vat_bp"?: number
                  }
                  Update: {
                    "is_estimated"?: boolean,"sale_item_id"?: string,"unit_cost_cents"?: number,"vat_bp"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "sale_item_costs_sale_item_id_fkey"
      columns: ["sale_item_id"]
isOneToOne: true
      referencedRelation: "sale_items"
      referencedColumns: ["id"]
    }
                  ]
                },"sale_items": {
                  Row: {
                    "discount_cents": number,"discount_type": Database["public"]['Enums']["discount_type"] | null,"discount_value": number | null,"id": string,"net_cents": number,"position": number,"product_name": string,"quantity": number,"refunded_cents": number,"returned_quantity": number,"sale_id": string,"sku": string,"total_cents": number,"unit_price_cents": number,"variant_id": string,"variant_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "discount_cents": number,"discount_type"?: Database["public"]['Enums']["discount_type"] | null,"discount_value"?: number | null,"id"?: string,"net_cents": number,"position": number,"product_name": string,"quantity": number,"refunded_cents"?: number,"returned_quantity"?: number,"sale_id": string,"sku": string,"total_cents": number,"unit_price_cents": number,"variant_id": string,"variant_name": string
                  }
                  Update: {
                    "discount_cents"?: number,"discount_type"?: Database["public"]['Enums']["discount_type"] | null,"discount_value"?: number | null,"id"?: string,"net_cents"?: number,"position"?: number,"product_name"?: string,"quantity"?: number,"refunded_cents"?: number,"returned_quantity"?: number,"sale_id"?: string,"sku"?: string,"total_cents"?: number,"unit_price_cents"?: number,"variant_id"?: string,"variant_name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sale_items_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "sales"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sale_items_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "sales_list"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sale_items_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "product_variants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sale_items_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "variant_catalog"
      referencedColumns: ["variant_id"]
    }
                  ]
                },"sale_return_items": {
                  Row: {
                    "quantity": number,"refund_cents": number,"return_id": string,"sale_item_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "quantity": number,"refund_cents": number,"return_id": string,"sale_item_id": string
                  }
                  Update: {
                    "quantity"?: number,"refund_cents"?: number,"return_id"?: string,"sale_item_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sale_return_items_return_id_fkey"
      columns: ["return_id"]
isOneToOne: false
      referencedRelation: "sale_returns"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sale_return_items_sale_item_id_fkey"
      columns: ["sale_item_id"]
isOneToOne: false
      referencedRelation: "sale_items"
      referencedColumns: ["id"]
    }
                  ]
                },"sale_returns": {
                  Row: {
                    "created_at": string,"created_by": string,"created_by_name": string,"id": string,"kind": Database["public"]['Enums']["return_kind"],"reason": string,"refund_cents": number,"refund_method": Database["public"]['Enums']["payment_method"],"sale_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by": string,"created_by_name": string,"id": string,"kind": Database["public"]['Enums']["return_kind"],"reason": string,"refund_cents": number,"refund_method": Database["public"]['Enums']["payment_method"],"sale_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"created_by_name"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["return_kind"],"reason"?: string,"refund_cents"?: number,"refund_method"?: Database["public"]['Enums']["payment_method"],"sale_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sale_returns_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sale_returns_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "sales"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sale_returns_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "sales_list"
      referencedColumns: ["id"]
    }
                  ]
                },"sales": {
                  Row: {
                    "cancelled_at": string | null,"change_cents": number | null,"confirmed_at": string | null,"created_at": string,"customer_id": string | null,"customer_identification": string | null,"customer_name": string | null,"discount_cents": number,"discount_type": Database["public"]['Enums']["discount_type"] | null,"discount_value": number | null,"id": string,"number": number | null,"payment_method": Database["public"]['Enums']["payment_method"] | null,"received_cents": number | null,"refunded_cents": number,"seller_id": string,"status": Database["public"]['Enums']["sale_status"],"subtotal_cents": number,"total_cents": number,"transfer_reference": string | null,"updated_at": string,"voided_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cancelled_at"?: string | null,"change_cents"?: number | null,"confirmed_at"?: string | null,"created_at"?: string,"customer_id"?: string | null,"customer_identification"?: string | null,"customer_name"?: string | null,"discount_cents"?: number,"discount_type"?: Database["public"]['Enums']["discount_type"] | null,"discount_value"?: number | null,"id": string,"number"?: number | null,"payment_method"?: Database["public"]['Enums']["payment_method"] | null,"received_cents"?: number | null,"refunded_cents"?: number,"seller_id": string,"status"?: Database["public"]['Enums']["sale_status"],"subtotal_cents"?: number,"total_cents"?: number,"transfer_reference"?: string | null,"updated_at"?: string,"voided_at"?: string | null
                  }
                  Update: {
                    "cancelled_at"?: string | null,"change_cents"?: number | null,"confirmed_at"?: string | null,"created_at"?: string,"customer_id"?: string | null,"customer_identification"?: string | null,"customer_name"?: string | null,"discount_cents"?: number,"discount_type"?: Database["public"]['Enums']["discount_type"] | null,"discount_value"?: number | null,"id"?: string,"number"?: number | null,"payment_method"?: Database["public"]['Enums']["payment_method"] | null,"received_cents"?: number | null,"refunded_cents"?: number,"seller_id"?: string,"status"?: Database["public"]['Enums']["sale_status"],"subtotal_cents"?: number,"total_cents"?: number,"transfer_reference"?: string | null,"updated_at"?: string,"voided_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "sales_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sales_seller_id_fkey"
      columns: ["seller_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"variant_costs": {
                  Row: {
                    "cost_cents": number,"variant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cost_cents": number,"variant_id": string
                  }
                  Update: {
                    "cost_cents"?: number,"variant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "variant_costs_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: true
      referencedRelation: "product_variants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "variant_costs_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: true
      referencedRelation: "variant_catalog"
      referencedColumns: ["variant_id"]
    }
                  ]
                },"variant_option_values": {
                  Row: {
                    "option_id": string,"option_value_id": string,"variant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "option_id": string,"option_value_id": string,"variant_id": string
                  }
                  Update: {
                    "option_id"?: string,"option_value_id"?: string,"variant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "variant_option_values_option_id_fkey"
      columns: ["option_id"]
isOneToOne: false
      referencedRelation: "product_options"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "variant_option_values_option_value_id_option_id_fkey"
      columns: ["option_value_id","option_id"]
isOneToOne: false
      referencedRelation: "product_option_values"
      referencedColumns: ["id","option_id"]
    },{
      foreignKeyName: "variant_option_values_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "product_variants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "variant_option_values_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "variant_catalog"
      referencedColumns: ["variant_id"]
    }
                  ]
                }
          }
          Views: {
            "movement_history": {
                  Row: {
                    "author_name": string,"created_at": string,"id": number,"on_hand_after": number,"product_name": string,"quantity": number,"reason": string | null,"sale_id": string | null,"sale_number": number | null,"search_text": string | null,"sku": string,"type": Database["public"]['Enums']["movement_type"],"variant_id": string,"variant_name": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "inventory_movements_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "sales"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inventory_movements_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "sales_list"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inventory_movements_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "product_variants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inventory_movements_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "variant_catalog"
      referencedColumns: ["variant_id"]
    }
                  ]
                },"sales_list": {
                  Row: {
                    "created_at": string,"customer_id": string | null,"customer_name": string | null,"fully_returned": boolean | null,"has_returns": boolean | null,"id": string,"number": number | null,"refunded_cents": number,"sale_date": string,"search_text": string | null,"seller_id": string,"seller_name": string,"status": Database["public"]['Enums']["sale_status"],"total_cents": number
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "sales_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sales_seller_id_fkey"
      columns: ["seller_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"variant_catalog": {
                  Row: {
                    "available": number | null,"image_path": string | null,"on_hand": number,"price_cents": number,"product_id": string,"product_name": string,"product_status": Database["public"]['Enums']["catalog_status"],"reserved": number,"search_text": string | null,"sku": string,"variant_id": string,"variant_name": string,"variant_status": Database["public"]['Enums']["catalog_status"]
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                }
          }
          Functions: {
            "adjust_stock":
{ Args: { "p_mode": string,"p_quantity": number,"p_reason": string,"p_request_id": string,"p_variant_id": string }; Returns: number
                           },
"cancel_sale_draft":
{ Args: { "p_sale_id": string }; Returns: undefined
                           },
"checkout_sale":
{ Args: { "expected_total_cents": number,"payload": Json,"payment": Json }; Returns: Json
                           },
"report_inventory":
{ Args: { "p_idle_days": number }; Returns: Json
                           },
"report_latest_sales":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"report_leaks":
{ Args: { "p_from": string,"p_time_zone": string,"p_to": string }; Returns: Json
                           },
"report_overview":
{ Args: { "p_from": string,"p_time_zone": string,"p_to": string }; Returns: Json
                           },
"report_products":
{ Args: { "p_from": string,"p_time_zone": string,"p_to": string }; Returns: Json
                           },
"return_sale_items":
{ Args: { "items": Json,"p_reason": string,"p_refund_method": Database["public"]['Enums']["payment_method"],"p_return_id": string,"p_sale_id": string }; Returns: Json
                           },
"save_product":
{ Args: { "payload": Json }; Returns: Json
                           },
"save_sale_draft":
{ Args: { "payload": Json }; Returns: Json
                           },
"void_sale":
{ Args: { "p_reason": string,"p_refund_method": Database["public"]['Enums']["payment_method"],"p_return_id": string,"p_sale_id": string }; Returns: Json
                           }
          }
          Enums: {
            "app_role": "admin"|"seller","catalog_status": "active"|"inactive"|"archived","discount_type": "amount"|"percent","movement_type": "adjustment"|"sale"|"void"|"return","payment_method": "cash"|"transfer","return_kind": "return"|"void","sale_status": "draft"|"confirmed"|"cancelled"|"voided"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "app_role": ["admin", "seller"],"catalog_status": ["active", "inactive", "archived"],"discount_type": ["amount", "percent"],"movement_type": ["adjustment", "sale", "void", "return"],"payment_method": ["cash", "transfer"],"return_kind": ["return", "void"],"sale_status": ["draft", "confirmed", "cancelled", "voided"]
          }
        }
} as const
