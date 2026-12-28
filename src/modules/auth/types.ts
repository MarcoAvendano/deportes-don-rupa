import type { Enums } from "@/shared/supabase/database.types";

export type AppRole = Enums<"app_role">;

export type CurrentUser = {
  id: string;
  email: string;
  fullName: string;
  role: AppRole;
};

export type SystemUser = CurrentUser & {
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt: string;
};

export const ROLE_LABELS: Record<AppRole, string> = {
  admin: "Administrador",
  seller: "Vendedor",
};
