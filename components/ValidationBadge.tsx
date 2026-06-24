"use client";

import { CheckCircle2, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

// Badge verde/rojo para validaciones (NIF/CIF, cuadre aritmético).
// `valid === null` => estado neutro (sin evaluar todavía).
export function ValidationBadge({
  valid,
  okText = "Válido",
  badText = "No válido",
  className,
}: {
  valid: boolean | null;
  okText?: string;
  badText?: string;
  className?: string;
}) {
  if (valid === null) return null;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
        valid
          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400"
          : "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-400",
        className
      )}
    >
      {valid ? (
        <CheckCircle2 className="size-3.5" />
      ) : (
        <XCircle className="size-3.5" />
      )}
      {valid ? okText : badText}
    </span>
  );
}
