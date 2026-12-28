import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoginForm } from "@/modules/auth";
import { getSession } from "@/modules/auth/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Ingresar" };

async function LoginCard() {
  if (await getSession()) redirect("/pos");
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h1>Ingresar</h1>
        </CardTitle>
        <CardDescription>Usa la cuenta que te dio el administrador.</CardDescription>
      </CardHeader>
      <CardContent>
        <LoginForm />
      </CardContent>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<Skeleton className="h-72 w-full rounded-xl" />}>
      <LoginCard />
    </Suspense>
  );
}
