import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ChangePasswordForm } from "@/modules/auth";
import { getSession } from "@/modules/auth/server";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Cambiar contraseña" };

async function ChangePasswordCard() {
  const session = await getSession();
  if (!session) redirect("/login");
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h1>Cambiar contraseña</h1>
        </CardTitle>
        <CardDescription>
          {session.mustChangePassword ? "Reemplaza la contraseña temporal para continuar." : session.email}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2">
        <ChangePasswordForm />
        {!session.mustChangePassword && (
          <Button variant="ghost" asChild>
            <Link href="/pos">Volver</Link>
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

export default function ChangePasswordPage() {
  return (
    <Suspense fallback={<Skeleton className="h-72 w-full rounded-xl" />}>
      <ChangePasswordCard />
    </Suspense>
  );
}
