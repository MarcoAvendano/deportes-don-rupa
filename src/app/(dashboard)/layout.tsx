import { Suspense } from "react";
import { requireUser } from "@/modules/auth/server";
import { SidebarInset, SidebarProvider } from "@/shared/ui/sidebar";
import { AppSidebar, MobileHeader, MobileHeaderBar } from "./_components/app-sidebar";

async function UserSidebar() {
  const user = await requireUser();
  return <AppSidebar user={user} />;
}

export default function DashboardLayout({ children }: LayoutProps<"/">) {
  return (
    <SidebarProvider>
      <Suspense fallback={<div className="hidden w-(--sidebar-width) shrink-0 border-r bg-sidebar md:block print:hidden" />}>
        <UserSidebar />
      </Suspense>
      <SidebarInset className="min-w-0">
        <Suspense fallback={<MobileHeaderBar />}>
          <MobileHeader />
        </Suspense>
        <div className="flex-1 p-4 md:p-6 print:p-0">
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
