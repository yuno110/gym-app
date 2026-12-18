
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "api": {
          Tables: {
            "app_versions": {
                  Row: {
                    "created_at": string,"latest_build": number,"minimum_build": number,"platform": string,"store_url": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"latest_build": number,"minimum_build": number,"platform": string,"store_url": string,"updated_at": string
                  }
                  Update: {
                    "created_at"?: string,"latest_build"?: number,"minimum_build"?: number,"platform"?: string,"store_url"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "approve_join":
{ Args: { "center_id": string,"center_member_id": string,"confirmed": boolean,"join_request_id": string,"mode": string,"previous_snapshot_id": string,"request_id": string,"review": string }; Returns: Json
                           },
"book_class":
{ Args: { "class_id": string,"pass_id": string,"request_id": string }; Returns: Json
                           },
"cancel_booking":
{ Args: { "booking_id": string,"request_id": string }; Returns: Json
                           },
"cancel_wait":
{ Args: { "booking_id": string,"request_id": string }; Returns: Json
                           },
"complete_signup":
{ Args: { "birth_date": string,"gender": string,"name": string,"request_id": string,"term_ids": (string)[] }; Returns: Json
                           },
"get_approved_link":
{ Args: { "center_id": string,"join_request_id": string }; Returns: Json
                           },
"get_calendar":
{ Args: { "center_id": string,"from_date": string,"until_date": string }; Returns: Json
                           },
"get_center_member":
{ Args: { "center_id": string,"center_member_id": string }; Returns: Json
                           },
"get_class_options":
{ Args: { "class_id": string }; Returns: Json
                           },
"get_class_roster":
{ Args: { "center_id": string,"class_id": string }; Returns: Json
                           },
"get_command_result":
{ Args: { "center_id": string,"input": Json,"operation": string,"request_id": string }; Returns: Json
                           },
"get_pass_history":
{ Args: { "pass_id": string }; Returns: Json
                           },
"is_registered":
{ Args: { "phone": string }; Returns: Json
                           },
"issue_pass":
{ Args: { "cancel_limit": number,"center_id": string,"center_member_id": string,"class_type_ids": (string)[],"ends_on": string,"hold_count_limit": number,"hold_days_limit": number,"kind": string,"name": string,"request_id": string,"starts_on": string,"total_uses": number }; Returns: Json
                           },
"join_waitlist":
{ Args: { "class_id": string,"pass_id": string,"request_id": string }; Returns: Json
                           },
"list_classes":
{ Args: { "center_id": string,"day": string }; Returns: Json
                           },
"list_join_requests":
{ Args: { "center_id": string }; Returns: Json
                           },
"list_link_candidates":
{ Args: { "center_id": string,"join_request_id": string }; Returns: Json
                           },
"list_my_bookings":
{ Args: { "center_id": string,"from_date": string,"until_date": string }; Returns: Json
                           },
"list_my_centers":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"list_notifications":
{ Args: { "center_id": string }; Returns: Json
                           },
"list_passes":
{ Args: { "center_id": string }; Returns: Json
                           },
"process_command":
{ Args: { "command_id": string }; Returns: Json
                           },
"register_device":
{ Args: { "platform": string,"request_id": string,"reset": boolean,"token": string }; Returns: Json
                           },
"request_join":
{ Args: { "center_id": string,"request_id": string,"term_id": string }; Returns: Json
                           },
"search_centers":
{ Args: { "query": string }; Returns: Json
                           },
"signup_status":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"update_profile":
{ Args: { "birth_date": string,"gender": string,"name": string,"request_id": string }; Returns: Json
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "api">]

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
  "api": {
          Enums: {
            
          }
        }
} as const
