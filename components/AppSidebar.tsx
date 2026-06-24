"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Building2,
  Files,
  FolderUp,
  LogOut,
  ScanLine,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useStore } from "@/lib/store";

const NAV = [
  { href: "/app/dashboard", label: "Dashboard", icon: BarChart3 },
  { href: "/app/empresa", label: "Mi empresa", icon: Building2 },
  { href: "/app/subir", label: "Subir factura", icon: Upload },
  { href: "/app/lote", label: "Subir pack", icon: FolderUp },
  { href: "/app/facturas", label: "Mis facturas", icon: Files },
];

// Solo visible para el gestor (ADMIN_EMAILS).
const NAV_ADMIN = { href: "/app/admin", label: "Verificación", icon: ShieldCheck };

function NavLinks({ vertical }: { vertical?: boolean }) {
  const pathname = usePathname();
  const { esAdmin } = useStore();
  const items = esAdmin ? [...NAV, NAV_ADMIN] : NAV;
  return (
    <nav
      className={cn(
        vertical ? "flex flex-col gap-1" : "flex gap-1 overflow-x-auto"
      )}
    >
      {items.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(href + "/");
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors",
              active
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"
            )}
          >
            <Icon className="size-4 shrink-0" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function AppSidebar() {
  const router = useRouter();
  const { user, logout } = useStore();

  function handleLogout() {
    logout();
    router.replace("/login");
  }

  return (
    <>
      {/* Desktop: sidebar fija a la izquierda */}
      <aside className="hidden md:flex w-60 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground">
        <Link
          href="/app/dashboard"
          className="flex items-center gap-2 px-5 py-5 text-lg font-semibold tracking-tight"
        >
          <ScanLine className="size-6 text-primary" />
          Factura Scanner
        </Link>
        <div className="flex-1 px-3">
          <NavLinks vertical />
        </div>
        <div className="border-t p-3">
          {user && (
            <p className="mb-2 truncate px-2 text-xs text-muted-foreground">
              {user.email}
            </p>
          )}
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="flex-1 justify-start gap-2"
              onClick={handleLogout}
            >
              <LogOut className="size-4" /> Cerrar sesión
            </Button>
            <ThemeToggle />
          </div>
        </div>
      </aside>

      {/* Móvil: barra superior */}
      <header className="md:hidden sticky top-0 z-40 border-b bg-sidebar text-sidebar-foreground">
        <div className="flex items-center justify-between px-4 py-3">
          <Link href="/app/dashboard" className="flex items-center gap-2 font-semibold">
            <ScanLine className="size-5 text-primary" />
            Factura Scanner
          </Link>
          <div className="flex items-center gap-0.5">
            <ThemeToggle />
            <Button variant="ghost" size="icon-sm" onClick={handleLogout} aria-label="Cerrar sesión">
              <LogOut className="size-4" />
            </Button>
          </div>
        </div>
        <div className="border-t px-2 pb-2 pt-1">
          <NavLinks />
        </div>
      </header>
    </>
  );
}
