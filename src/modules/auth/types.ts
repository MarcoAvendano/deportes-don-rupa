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

export type SystemUserPage = {
  users: SystemUser[];
  total: number;
  /** The page actually shown, which is 1 when the requested one does not exist. */
  page: number;
};

export const ROLE_LABELS: Record<AppRole, string> = {
  admin: "Administrador",
  seller: "Vendedor",
};
