"use client";

import { useState } from "react";
import { Check, Pencil, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ValidationBadge } from "@/components/ValidationBadge";
import type { FieldStatus } from "@/lib/types";

export interface ConceptCardProps {
  label: string;
  value: string;
  status: FieldStatus;
  onAccept: () => void;
  onChange: (value: string) => void;
  valid?: boolean | null;
  type?: "text" | "number" | "date";
  options?: { value: string; label: string }[];
  placeholder?: string;
  hint?: string;
}

const STATUS_STYLES: Record<FieldStatus, string> = {
  pendiente: "border-border bg-card",
  aceptado: "border-emerald-300 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/30",
  editado: "border-blue-300 bg-blue-50/60 dark:border-blue-900 dark:bg-blue-950/30",
};

export function ConceptCard({
  label,
  value,
  status,
  onAccept,
  onChange,
  valid = null,
  type = "text",
  options,
  placeholder,
  hint,
}: ConceptCardProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  function startEdit() {
    setDraft(value);
    setEditing(true);
  }
  function save() {
    onChange(draft);
    setEditing(false);
  }
  function cancel() {
    setDraft(value);
    setEditing(false);
  }

  return (
    <div
      className={cn(
        "flex items-start justify-between gap-3 rounded-lg border p-3 transition-colors",
        STATUS_STYLES[status]
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">{label}</span>
          <ValidationBadge valid={valid} />
        </div>

        {editing ? (
          <div className="mt-1.5 flex items-center gap-2">
            {options ? (
              <Select value={draft} onValueChange={setDraft}>
                <SelectTrigger className="h-8 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {options.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                autoFocus
                type={type}
                value={draft}
                placeholder={placeholder}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") save();
                  if (e.key === "Escape") cancel();
                }}
                className="h-8"
              />
            )}
            <Button size="icon-sm" variant="default" onClick={save} aria-label="Guardar">
              <Check className="size-4" />
            </Button>
            <Button size="icon-sm" variant="ghost" onClick={cancel} aria-label="Cancelar">
              <X className="size-4" />
            </Button>
          </div>
        ) : (
          <p
            className={cn(
              "mt-0.5 truncate text-sm",
              value ? "font-medium" : "text-muted-foreground"
            )}
            title={value || undefined}
          >
            {displayValue(value, options)}
          </p>
        )}

        {hint && !editing && (
          <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
        )}
      </div>

      {!editing && (
        <div className="flex shrink-0 items-center gap-1">
          <Button
            size="icon-sm"
            variant={status === "aceptado" ? "default" : "outline"}
            onClick={onAccept}
            aria-label="Aceptar"
            title="Aceptar"
          >
            <Check className="size-4" />
          </Button>
          <Button
            size="icon-sm"
            variant="outline"
            onClick={startEdit}
            aria-label="Editar"
            title="Editar"
          >
            <Pencil className="size-4" />
          </Button>
        </div>
      )}
    </div>
  );
}

function displayValue(
  value: string,
  options?: { value: string; label: string }[]
): string {
  if (!value) return "—";
  if (options) return options.find((o) => o.value === value)?.label ?? value;
  return value;
}
