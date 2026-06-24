"use client";

import { useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  FolderUp,
  Loader2,
  Play,
  Save,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ValidationBadge } from "@/components/ValidationBadge";
import { ReviewWorkspace } from "@/components/ReviewWorkspace";
import { fileToImages } from "@/components/UploadDropzone";
import { useStore } from "@/lib/store";
import { aplicarQr, type AeatQrData } from "@/lib/qr";
import { buildInvoice } from "@/lib/normalize";
import { comprobarCuadre, validarIdentificador } from "@/lib/validators";
import { cn } from "@/lib/utils";
import type { EmpresaData, ExtractedInvoice, Invoice } from "@/lib/types";

type Status = "pendiente" | "procesando" | "listo" | "error" | "guardado";

interface Item {
  id: string;
  file: File;
  status: Status;
  invoice?: ExtractedInvoice;
  images?: string[]; // páginas del documento (para el visor en grande)
  qr?: AeatQrData | null;
  error?: string;
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

function prefillReceptor(inv: ExtractedInvoice, empresa: EmpresaData | null): ExtractedInvoice {
  if (empresa && !inv.receptor.nif && !inv.receptor.nombre) {
    return {
      ...inv,
      receptor: {
        nombre: empresa.nombre,
        nif: empresa.nif,
        nifIva: null,
        domicilio: empresa.domicilio ?? null,
        cp: empresa.cp ?? null,
        municipio: empresa.municipio ?? null,
        provincia: empresa.provincia ?? null,
        pais: empresa.pais ?? "España",
      },
    };
  }
  return inv;
}

function eur(n: number, m = "EUR") {
  try {
    return new Intl.NumberFormat("es-ES", { style: "currency", currency: m || "EUR" }).format(n || 0);
  } catch {
    return `${(n || 0).toFixed(2)} €`;
  }
}

export default function LotePage() {
  const router = useRouter();
  const { empresa, addFactura } = useStore();
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reviewIndex, setReviewIndex] = useState<number | null>(null);

  const update = (id: string, patch: Partial<Item>) =>
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));

  function addFiles(files: FileList | null) {
    if (!files?.length) return;
    const nuevos: Item[] = Array.from(files).map((file) => ({
      id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 7)}`,
      file,
      status: "pendiente",
    }));
    setItems((prev) => [...prev, ...nuevos]);
  }

  async function processAll() {
    setProcessing(true);
    // Procesa secuencialmente para respetar los límites de la API gratuita.
    const pendientes = items.filter((it) => it.status === "pendiente" || it.status === "error");
    for (const it of pendientes) {
      update(it.id, { status: "procesando", error: undefined });
      try {
        const { images, qr } = await fileToImages(it.file);
        const res = await fetch("/api/extract", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageDataUrls: images }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || "Error de extracción");
        update(it.id, {
          status: "listo",
          qr,
          images,
          invoice: prefillReceptor(aplicarQr(data.invoice, qr), empresa),
        });
      } catch (e) {
        update(it.id, { status: "error", error: e instanceof Error ? e.message : "Error" });
      }
      await delay(700);
    }
    setProcessing(false);
  }

  async function saveAll() {
    const listos = items.filter((it) => it.status === "listo" && it.invoice);
    if (listos.length === 0) {
      toast.error("No hay facturas listas para guardar.");
      return;
    }
    setSaving(true);
    let ok = 0;
    for (const it of listos) {
      try {
        await addFactura(buildInvoice(it.invoice!), it.file);
        update(it.id, { status: "guardado" });
        ok++;
      } catch {
        update(it.id, { status: "error", error: "No se pudo guardar" });
      }
    }
    setSaving(false);
    toast.success(`${ok} factura${ok === 1 ? "" : "s"} guardada${ok === 1 ? "" : "s"}.`);
    if (ok > 0) router.push("/app/facturas");
  }

  const counts = {
    total: items.length,
    listo: items.filter((i) => i.status === "listo").length,
    error: items.filter((i) => i.status === "error").length,
    guardado: items.filter((i) => i.status === "guardado").length,
    pendiente: items.filter((i) => i.status === "pendiente").length,
  };
  const done = items.filter((i) => ["listo", "error", "guardado"].includes(i.status)).length;
  // Facturas con datos extraídos: navegables en la revisión a pantalla completa.
  const reviewable = items.filter((it) => it.invoice);
  const openReview = (id: string) => {
    const i = reviewable.findIndex((r) => r.id === id);
    if (i >= 0) setReviewIndex(i);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <FolderUp className="size-6 text-primary" /> Subir un pack de facturas
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Selecciona varias facturas (imágenes o PDF). Se procesan una a una; revisa
          las que lo necesiten y guárdalas todas de golpe.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={() => inputRef.current?.click()} disabled={processing} className="gap-1.5">
          <FolderUp className="size-4" /> Añadir archivos
        </Button>
        <Button onClick={processAll} disabled={processing || counts.pendiente + counts.error === 0} className="gap-1.5">
          {processing ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
          Procesar {counts.pendiente + counts.error > 0 ? `(${counts.pendiente + counts.error})` : ""}
        </Button>
        <Button
          variant="outline"
          onClick={() => setReviewIndex(0)}
          disabled={reviewable.length === 0}
          className="gap-1.5"
        >
          <Eye className="size-4" /> Revisar {reviewable.length > 0 ? `(${reviewable.length})` : ""}
        </Button>
        <Button
          variant="outline"
          onClick={saveAll}
          disabled={saving || counts.listo === 0}
          className="gap-1.5"
        >
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          Guardar todas {counts.listo > 0 ? `(${counts.listo})` : ""}
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept="image/*,application/pdf"
          multiple
          className="hidden"
          onChange={(e) => addFiles(e.target.files)}
        />
      </div>

      {processing && (
        <div className="space-y-1">
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-primary transition-all"
              style={{ width: `${counts.total ? (done / counts.total) * 100 : 0}%` }}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Procesando… {done}/{counts.total}
          </p>
        </div>
      )}

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-16 text-center">
          <FolderUp className="size-10 text-muted-foreground/50" />
          <p className="text-sm text-muted-foreground">
            Añade varias facturas para procesarlas en lote.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Archivo</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Emisor</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Cuadre</TableHead>
                <TableHead>NIF</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((it) => {
                const inv = it.invoice;
                const cuadre = inv ? comprobarCuadre(inv) : null;
                const nifVal = inv?.emisor.nif ? validarIdentificador(inv.emisor.nif).valido : null;
                return (
                  <TableRow key={it.id}>
                    <TableCell className="max-w-40 truncate font-medium" title={it.file.name}>
                      {it.file.name}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={it.status} error={it.error} />
                    </TableCell>
                    <TableCell className="max-w-36 truncate">{inv?.emisor.nombre || "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {inv ? eur(inv.totalFactura, inv.moneda) : "—"}
                    </TableCell>
                    <TableCell>
                      {cuadre ? <ValidationBadge valid={cuadre.cuadra} okText="OK" badText="Descuadre" /> : "—"}
                    </TableCell>
                    <TableCell>
                      <ValidationBadge valid={nifVal} okText="OK" badText="Revisar" />
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        {inv && (
                          <Button size="icon-sm" variant="ghost" onClick={() => openReview(it.id)} aria-label="Revisar">
                            <Eye className="size-4" />
                          </Button>
                        )}
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label="Quitar"
                          disabled={processing}
                          onClick={() => setItems((prev) => prev.filter((x) => x.id !== it.id))}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {reviewIndex !== null && reviewable[reviewIndex] && (
        <ReviewWorkspace
          items={reviewable.map((it) => ({
            id: it.id,
            title: it.file.name,
            images: it.images ?? [],
            extracted: it.invoice!,
            qr: it.qr,
            saved: it.status === "guardado",
          }))}
          index={reviewIndex}
          empresa={empresa}
          onIndexChange={setReviewIndex}
          onClose={() => setReviewIndex(null)}
          onSave={async (id, inv: Invoice) => {
            const it = items.find((x) => x.id === id);
            if (!it) return;
            try {
              await addFactura(inv, it.file);
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "No se pudo guardar.");
              return;
            }
            update(id, { status: "guardado" });
            toast.success("Factura guardada.");
            // Avanza a la siguiente factura para revisar rápido.
            setReviewIndex((prev) =>
              prev !== null && prev + 1 < reviewable.length ? prev + 1 : prev
            );
          }}
        />
      )}
    </div>
  );
}

function StatusBadge({ status, error }: { status: Status; error?: string }) {
  const map: Record<Status, { label: string; cls: string; icon?: ReactNode }> = {
    pendiente: { label: "Pendiente", cls: "bg-muted text-muted-foreground" },
    procesando: {
      label: "Procesando",
      cls: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
      icon: <Loader2 className="size-3 animate-spin" />,
    },
    listo: {
      label: "Listo",
      cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
      icon: <CheckCircle2 className="size-3" />,
    },
    guardado: {
      label: "Guardada",
      cls: "bg-emerald-600 text-white",
      icon: <CheckCircle2 className="size-3" />,
    },
    error: {
      label: "Error",
      cls: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300",
      icon: <AlertCircle className="size-3" />,
    },
  };
  const s = map[status];
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium", s.cls)}
      title={error}
    >
      {s.icon}
      {s.label}
    </span>
  );
}
