"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertCircle, Maximize2, RefreshCw, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { UploadDropzone, type UploadResult } from "@/components/UploadDropzone";
import { InvoiceReview } from "@/components/InvoiceReview";
import { ReviewWorkspace } from "@/components/ReviewWorkspace";
import { useStore } from "@/lib/store";
import { aplicarQr } from "@/lib/qr";
import type { ExtractedInvoice, Invoice } from "@/lib/types";

type Stage = "idle" | "processing" | "review" | "error";

export default function SubirPage() {
  const router = useRouter();
  const { empresa, addFactura } = useStore();
  const [stage, setStage] = useState<Stage>("idle");
  const [upload, setUpload] = useState<UploadResult | null>(null);
  const [extracted, setExtracted] = useState<ExtractedInvoice | null>(null);
  const [error, setError] = useState<string>("");
  const [expanded, setExpanded] = useState(false);

  const images = upload?.images ?? [];

  async function process(up: UploadResult) {
    setUpload(up);
    setStage("processing");
    setError("");
    try {
      const res = await fetch("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageDataUrls: up.images }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "No se pudo procesar la factura.");
      }
      // Los datos del QR tributario (si lo hay) prevalecen sobre la IA.
      setExtracted(aplicarQr(data.invoice as ExtractedInvoice, up.qr));
      setStage("review");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error desconocido.");
      setStage("error");
    }
  }

  function reset() {
    setStage("idle");
    setUpload(null);
    setExtracted(null);
    setError("");
  }

  async function handleSave(invoice: Invoice) {
    try {
      await addFactura(invoice, upload?.file);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar la factura.");
      return;
    }
    toast.success("Factura guardada.");
    router.push("/app/facturas");
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <Upload className="size-6 text-primary" /> Subir factura
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Sube o fotografía una factura; la IA extrae los datos y tú los
            confirmas.
          </p>
        </div>
        {stage !== "idle" && (
          <Button variant="outline" size="sm" onClick={reset} className="gap-1.5">
            <RefreshCw className="size-4" /> Nueva
          </Button>
        )}
      </div>

      {!empresa && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
          <AlertCircle className="size-4 shrink-0" />
          <span>
            Aún no has rellenado los{" "}
            <Link href="/app/empresa" className="font-medium underline">
              datos de tu empresa
            </Link>
            ; el receptor no se pre-rellenará.
          </span>
        </div>
      )}

      {stage === "idle" && <UploadDropzone onUpload={process} />}

      {(stage === "processing" || stage === "review" || stage === "error") && images.length > 0 && (
        <div className="grid gap-6 md:grid-cols-[260px_1fr]">
          <div className="space-y-3">
            <div className="overflow-hidden rounded-xl border bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={images[0]} alt="Factura subida" className="max-h-80 w-full object-contain" />
            </div>
            {images.length > 1 && (
              <p className="text-center text-xs text-muted-foreground">
                PDF de {images.length} páginas (enviadas como una sola factura)
              </p>
            )}
            {stage === "review" && (
              <Button variant="outline" size="sm" className="w-full gap-1.5" onClick={() => setExpanded(true)}>
                <Maximize2 className="size-4" /> Abrir en grande
              </Button>
            )}
          </div>

          <div>
            {stage === "processing" && <ProcessingSkeleton />}

            {stage === "error" && (
              <div className="space-y-3 rounded-xl border border-red-300 bg-red-50 p-4 text-sm dark:border-red-900 dark:bg-red-950/40">
                <p className="flex items-center gap-2 font-medium text-red-700 dark:text-red-400">
                  <AlertCircle className="size-4" /> No se pudo procesar
                </p>
                <p className="text-red-700/90 dark:text-red-300/90">{error}</p>
                <p className="text-xs text-muted-foreground">
                  Comprueba que has configurado la API key en{" "}
                  <code className="rounded bg-muted px-1">.env.local</code> y que el
                  modelo acepta imágenes. Reinicia el servidor tras cambiarla.
                </p>
                <Button size="sm" variant="outline" onClick={reset} className="gap-1.5">
                  <RefreshCw className="size-4" /> Intentar de nuevo
                </Button>
              </div>
            )}

            {stage === "review" && extracted && (
              <InvoiceReview
                extracted={extracted}
                empresa={empresa}
                qr={upload?.qr ?? null}
                onSave={handleSave}
              />
            )}
          </div>
        </div>
      )}

      {expanded && extracted && (
        <ReviewWorkspace
          items={[
            {
              id: "single",
              title: upload?.file?.name ?? "Factura",
              images,
              extracted,
              qr: upload?.qr ?? null,
              saved: false,
            },
          ]}
          index={0}
          empresa={empresa}
          onIndexChange={() => {}}
          onClose={() => setExpanded(false)}
          onSave={async (_id, inv) => {
            setExpanded(false);
            await handleSave(inv);
          }}
        />
      )}
    </div>
  );
}

function ProcessingSkeleton() {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <RefreshCw className="size-4 animate-spin" /> La IA está leyendo la
        factura…
      </div>
      {Array.from({ length: 5 }).map((_, i) => (
        <Skeleton key={i} className="h-12 w-full rounded-lg" />
      ))}
    </div>
  );
}
