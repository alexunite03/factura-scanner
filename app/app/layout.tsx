"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AppSidebar } from "@/components/AppSidebar";
import { useStore } from "@/lib/store";

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { user } = useStore();

  // Guarda blanda para la demo: sin sesión, vuelve al login.
  useEffect(() => {
    if (!user) router.replace("/login");
  }, [user, router]);

  if (!user) {
    return (
      <div className="flex flex-1 items-center justify-center p-10 text-sm text-muted-foreground">
        Redirigiendo al inicio de sesión…
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-1 flex-col md:flex-row">
      <AppSidebar />
      <main className="flex-1 bg-muted/30">
        <div className="mx-auto w-full max-w-4xl px-4 py-6 md:px-8 md:py-10">
          {children}
        </div>
      </main>
    </div>
  );
}
