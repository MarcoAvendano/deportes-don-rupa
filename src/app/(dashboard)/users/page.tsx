import type { Metadata } from "next";
import { Suspense } from "react";
import { CreateUserDialog, ROLE_LABELS, UserRowActions } from "@/modules/auth";
import { listUsers, requireAdmin } from "@/modules/auth/server";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/page-skeleton";
import { Pagination } from "@/shared/components/pagination";
import { parsePage, parsePageSize } from "@/shared/lib/search";
import { Badge } from "@/shared/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";

export const metadata: Metadata = { title: "Usuarios" };

async function UsersContent({ searchParams }: { searchParams: PageProps<"/users">["searchParams"] }) {
  const currentUser = await requireAdmin();
  const params = await searchParams;
  const pageSize = parsePageSize(params.size);
  const { users, total, page } = await listUsers({ page: parsePage(params.page), pageSize });
  return (
    <>
      <PageHeader title="Usuarios" description="Personas que pueden ingresar al sistema.">
        <CreateUserDialog />
      </PageHeader>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Nombre</TableHead>
            <TableHead>Correo</TableHead>
            <TableHead>Rol</TableHead>
            <TableHead>Estado</TableHead>
            <TableHead className="text-right">Acciones</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.map((user) => (
            <TableRow key={user.id}>
              <TableCell className="font-medium">{user.fullName}</TableCell>
              <TableCell>{user.email}</TableCell>
              <TableCell>{ROLE_LABELS[user.role]}</TableCell>
              <TableCell>
                {!user.isActive ? (
                  <Badge variant="outline">Inactivo</Badge>
                ) : user.mustChangePassword ? (
                  <Badge variant="secondary">Contraseña temporal</Badge>
                ) : (
                  <Badge>Activo</Badge>
                )}
              </TableCell>
              <TableCell>
                <UserRowActions user={user} isCurrentUser={user.id === currentUser.id} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Pagination page={page} pageSize={pageSize} total={total} />
    </>
  );
}

export default function UsersPage({ searchParams }: PageProps<"/users">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <UsersContent searchParams={searchParams} />
    </Suspense>
  );
}
