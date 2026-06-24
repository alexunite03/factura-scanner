"use client";

import { useCallback, useEffect } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DocumentViewer } from "@/components/DocumentViewer";
import { InvoiceReview } from "@/components/InvoiceReview";
import type { AeatQrData } from "@/lib/qr";
import type { EmpresaData, ExtractedInvoice, Invoice } from "@/lib/types";

export interface ReviewWorkspaceItem {
  id: string;
  title: string;
  images: string[];
  extracted: ExtractedInvoice;
  qr?: AeatQrData | null;
  saved?: boolean;
}

// Pantalla de revisión a tamaño completo: documento a la izquierda, datos a la
// derecha, con navegación anterior/siguiente (botones + flechas del teclado).
export function ReviewWorkspace({
  items,
  index,
  empresa,
  onIndexChange,
  onSave,
  onClose,
}: {
  items: ReviewWorkspaceItem[];
  index: number;
  empresa: EmpresaData | null;
  onIndexChange: (i: number) => void;
  onSave: (id: string, invoice: Invoice) => void | Promise<void>;
  onClose: () => void;
}) {
  const item = items[index];
  const go = useCallback(
    (delta: number) => {
      const n = index + delta;
      if (n >= 0 && n < items.length) onIndexChange(n);
    },
    [index, items.length, onIndexChange]
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      // No secuestrar las flechas mientras se escribe en un campo.
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "ArrowRight") go(1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, onClose]);

  if (!item) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      {/* Cabecera */}
      <div className="flex items-center justify-between gap-3 border-b px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Cerrar revisión">
            <X className="size-4" />
          </Button>
          <span className="truncate text-sm font-medium" title={item.title}>
            {item.title}
          </span>
          {item.saved && (
            <Badge className="shrink-0 bg-emerald-600 text-white hover:bg-emerald-600">Guardada</Badge>
          )}
        </div>
        {items.length > 1 && (
          <div className="flex shrink-0 items-center gap-1">
            <Button variant="outline" size="sm" className="gap-1" onClick={() => go(-1)} disabled={index === 0}>
              <ChevronLeft className="size-4" /> Anterior
            </Button>
            <span className="px-1 text-sm tabular-nums text-muted-foreground">
              {index + 1} / {items.length}
            </span>
            <Button variant="outline" size="sm" className="gap-1" onClick={() => go(1)} disabled={index === items.length - 1}>
              Siguiente <ChevronRight className="size-4" />
            </Button>
          </div>
        )}
      </div>

      {/* Cuerpo: documento | datos */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="min-h-0 border-b lg:w-1/2 lg:border-b-0 lg:border-r">
          <DocumentViewer key={item.id} images={item.images} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 lg:w-1/2">
          <InvoiceReview
            key={item.id}
            extracted={item.extracted}
            empresa={empresa}
            qr={item.qr ?? null}
            onSave={(inv) => onSave(item.id, inv)}
          />
        </div>
      </div>
    </div>
  );
}
