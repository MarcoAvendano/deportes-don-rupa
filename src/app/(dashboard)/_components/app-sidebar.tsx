"use client";

import { Contact, KeyRound, LogOut, Package, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { logout, ROLE_LABELS, type CurrentUser } from "@/modules/auth";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/shared/ui/sidebar";

const NAV_ITEMS = [
  { href: "/products", label: "Productos", icon: Package, adminOnly: true },
  { href: "/customers", label: "Clientes", icon: Contact, adminOnly: false },
  { href: "/users", label: "Usuarios", icon: Users, adminOnly: true },
];

export function AppSidebar({ user }: { user: CurrentUser }) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  const items = NAV_ITEMS.filter((item) => !item.adminOnly || user.role === "admin");

  return (
    <Sidebar className="print:hidden">
      <SidebarHeader className="px-4 py-4 font-semibold tracking-tight">Deportes Don Rupa</SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            {items.map(({ href, label, icon: Icon }) => (
              <SidebarMenuItem key={href}>
                <SidebarMenuButton asChild isActive={pathname === href || pathname.startsWith(`${href}/`)}>
                  <Link href={href} onClick={() => setOpenMobile(false)}>
                    <Icon />
                    {label}
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <div className="px-2 text-sm">
          <p className="truncate font-medium">{user.fullName}</p>
          <p className="text-xs text-muted-foreground">{ROLE_LABELS[user.role]}</p>
        </div>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild>
              <Link href="/change-password">
                <KeyRound /> Cambiar contraseña
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <form action={logout}>
              <SidebarMenuButton type="submit">
                <LogOut /> Cerrar sesión
              </SidebarMenuButton>
            </form>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
