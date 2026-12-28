import { SportShoe } from "lucide-react";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="grid min-h-svh place-items-center bg-muted/40 p-4">
      <div className="w-full max-w-sm">
        <p className="flex justify-center pb-2"><SportShoe size={50} /></p>
        <p className="mb-6 text-center text-lg font-semibold tracking-tight">Deportes Don Rupa</p>
        {children}
      </div>
    </main>
  );
}
