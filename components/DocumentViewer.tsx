"use client";

import { useState } from "react";
import { FileWarning, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";

// Visor del documento original (imágenes JPEG; un PDF llega como varias páginas).
// Zoom por porcentaje de ancho; el contenedor hace scroll cuando se amplía.
export function DocumentViewer({ images }: { images: string[] }) {
  const [zoom, setZoom] = useState(1);
  const hasImages = images && images.length > 0;
  const step = (delta: number) =>
    setZoom((z) => Math.min(3, Math.max(0.5, Math.round((z + delta) * 100) / 100)));

  return (
    <div className="flex h-full flex-col bg-muted/30">
      <div className="flex items-center justify-between gap-2 border-b bg-background/70 px-3 py-1.5 text-xs text-muted-foreground backdrop-blur">
        <span>
          {hasImages ? `${images.length} página${images.length === 1 ? "" : "s"}` : "Sin documento"}
        </span>
        <div className="flex items-center gap-0.5">
          <Button variant="ghost" size="icon-sm" disabled={!hasImages || zoom <= 0.5} onClick={() => step(-0.25)} aria-label="Alejar">
            <Minus className="size-4" />
          </Button>
          <span className="w-11 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
          <Button variant="ghost" size="icon-sm" disabled={!hasImages || zoom >= 3} onClick={() => step(0.25)} aria-label="Acercar">
            <Plus className="size-4" />
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-4">
        {hasImages ? (
          <div className="mx-auto flex flex-col items-center gap-3" style={{ width: `${zoom * 100}%` }}>
            {images.map((src, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={i}
                src={src}
                alt={`Página ${i + 1}`}
                className="w-full rounded-lg border bg-white shadow-sm"
              />
            ))}
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
            <FileWarning className="size-8 text-muted-foreground/40" />
            El documento original no está disponible aquí.
          </div>
        )}
      </div>
    </div>
  );
}
