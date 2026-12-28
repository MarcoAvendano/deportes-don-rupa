import type { Metadata } from "next";
import { Suspense } from "react";
import { CreateUserDialog, ROLE_LABELS, UserRowActions } from "@/modules/auth";
import { listUsers, requireAdmin } from "@/modules/auth/server";
import { PageHeader } from "@/shared/components/page-header";
import { Badge } from "@/shared/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { PageSkeleton } from "@/shared/components/page-skeleton";

export const metadata: Metadata = { title: "Usuarios" };

async function UsersContent() {
  const currentUser = await requireAdmin();
  const users = await listUsers();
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
    </>
  );
}

export default function UsersPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <UsersContent />
    </Suspense>
  );
}
