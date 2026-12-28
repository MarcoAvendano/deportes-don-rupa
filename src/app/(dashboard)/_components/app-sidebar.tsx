"use client";

import {
  Contact,
  History,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Package,
  ReceiptText,
  ShoppingCart,
  SportShoeIcon,
  Users,
  Warehouse,
} from "lucide-react";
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
  SidebarTrigger,
  useSidebar,
} from "@/shared/ui/sidebar";

/** A printable ticket is shown without any menu. */
const isBare = (pathname: string) => pathname.endsWith("/receipt");

export function MobileHeaderBar() {
  return (
    <div className="flex h-12 items-center border-b px-4 md:hidden print:hidden">
      <SidebarTrigger aria-label="Abrir menú" />
      <span className="ml-2 font-medium">Deportes Don Rupa</span>
    </div>
  );
}

export function MobileHeader() {
  return isBare(usePathname()) ? null : <MobileHeaderBar />;
}

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, adminOnly: true },
  {
    href: "/pos",
    label: "Punto de venta",
    icon: ShoppingCart,
    adminOnly: false,
  },
  { href: "/sales", label: "Ventas", icon: ReceiptText, adminOnly: false },
  { href: "/products", label: "Productos", icon: Package, adminOnly: true },
  { href: "/inventory", label: "Inventario", icon: Warehouse, adminOnly: true },
  {
    href: "/inventory/movements",
    label: "Movimientos",
    icon: History,
    adminOnly: true,
  },
  { href: "/customers", label: "Clientes", icon: Contact, adminOnly: false },
  { href: "/users", label: "Usuarios", icon: Users, adminOnly: true },
];

export function AppSidebar({ user }: { user: CurrentUser }) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  const items = NAV_ITEMS.filter(
    (item) => !item.adminOnly || user.role === "admin",
  );
  // The most specific entry wins: "Inventario" is not active on its "Movimientos" sub-route.
  const active = items
    .filter(({ href }) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0];
  if (isBare(pathname)) return null;

  return (
    <Sidebar className="print:hidden">
      <SidebarHeader className="px-4 py-4 font-semibold tracking-tight">
        <SportShoeIcon /> Deportes Don Rupa
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            {items.map(({ href, label, icon: Icon }) => (
              <SidebarMenuItem key={href}>
                <SidebarMenuButton asChild isActive={href === active?.href}>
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
          <p className="text-xs text-muted-foreground">
            {ROLE_LABELS[user.role]}
          </p>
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
