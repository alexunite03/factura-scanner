"use client";

import type { ReactNode } from "react";
import { ThemeProvider } from "next-themes";
import { StoreProvider } from "@/lib/store";
import { Toaster } from "@/components/ui/sonner";

// Envoltorio cliente para los providers globales (tema + estado + toasts).
export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
      <StoreProvider>
        {children}
        <Toaster richColors position="bottom-right" />
      </StoreProvider>
    </ThemeProvider>
  );
}
