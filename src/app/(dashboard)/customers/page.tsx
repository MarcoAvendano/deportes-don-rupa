import { UserPlus } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { CustomerFormDialog } from "@/modules/customers";
import { listCustomers } from "@/modules/customers/server";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/page-skeleton";
import { Pagination } from "@/shared/components/pagination";
import { SearchInput } from "@/shared/components/search-input";
import { parsePage, parseQuery } from "@/shared/lib/search";
import { Button } from "@/shared/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";

export const metadata: Metadata = { title: "Clientes" };

async function CustomersContent({ searchParams }: { searchParams: PageProps<"/customers">["searchParams"] }) {
  const params = await searchParams;
  const q = parseQuery(params.q);
  const { customers, total, page } = await listCustomers({ q, page: parsePage(params.page) });

  return (
    <>
      <PageHeader title="Clientes" description="Personas y empresas a las que vende la tienda.">
        <CustomerFormDialog
          trigger={
            <Button>
              <UserPlus /> Nuevo cliente
            </Button>
          }
        />
      </PageHeader>
      <div className="mb-4">
        <SearchInput label="Buscar clientes" placeholder="Buscar por nombre o identificación" />
      </div>
      {customers.length === 0 ? (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          {q ? "No hay clientes que coincidan con la búsqueda." : "Todavía no hay clientes."}
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nombre</TableHead>
              <TableHead>Identificación</TableHead>
              <TableHead>Dirección</TableHead>
              <TableHead>Teléfono</TableHead>
              <TableHead>Correo</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {customers.map((customer) => (
              <TableRow key={customer.id}>
                <TableCell className="font-medium">{customer.fullName}</TableCell>
                <TableCell>{customer.identification}</TableCell>
                <TableCell>{customer.address}</TableCell>
                <TableCell>{customer.phone ?? "—"}</TableCell>
                <TableCell>{customer.email ?? "—"}</TableCell>
                <TableCell className="text-right">
                  <CustomerFormDialog
                    customer={customer}
                    trigger={
                      <Button variant="ghost" size="sm">
                        Editar
                      </Button>
                    }
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Pagination page={page} total={total} />
    </>
  );
}

export default function CustomersPage({ searchParams }: PageProps<"/customers">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CustomersContent searchParams={searchParams} />
    </Suspense>
  );
}
