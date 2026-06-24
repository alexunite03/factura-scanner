"use client";

// Vista del GESTOR (contable): facturas de todos los clientes con su documento
// original al lado, para verificarlas. Las VERI*FACTU no entran en la cola:
// ya constan en la AEAT (el QR remite los registros); se verifica el resto
// (No VERI*FACTU y regímenes no acogidos al reglamento).

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, FileSearch, Loader2, ShieldCheck, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { ValidationBadge } from "@/components/ValidationBadge";
import { useStore } from "@/lib/store";
import { comprobarCuadre, validarIdentificador } from "@/lib/validators";
import { MODO_VERIFACTU_LABELS, modoVerifactu } from "@/lib/spanish-tax";
import { cn } from "@/lib/utils";
import type { Invoice } from "@/lib/types";

interface Fila {
  email: string;
  invoice: Invoice;
}

type Filtro = "pendientes" | "verificadas" | "verifactu" | "todas";

const FILTROS: { id: Filtro; label: string }[] = [
  { id: "pendientes", label: "Pendientes de verificar" },
  { id: "verificadas", label: "Verificadas" },
  { id: "verifactu", label: "VERI*FACTU (ya en AEAT)" },
  { id: "todas", label: "Todas" },
];

function eur(n: number, m = "EUR") {
  try {
    return new Intl.NumberFormat("es-ES", { style: "currency", currency: m || "EUR" }).format(n || 0);
  } catch {
    return `${(n || 0).toFixed(2)} €`;
  }
}

// Requiere verificación todo lo que no sea VERI*FACTU (la AEAT ya tiene esas).
const requiereVerificacion = (f: Invoice) => modoVerifactu(f.verifactu) !== "verifactu";

export default function AdminPage() {
  const { user, esAdmin, ready } = useStore();
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("pendientes");
  const [doc, setDoc] = useState<Fila | null>(null);
  const [marcando, setMarcando] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const res = await fetch(`/api/admin/facturas?email=${encodeURIComponent(user.email)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { facturas: Fila[] };
      setFilas(data.facturas);
    } catch {
      toast.error("No se pudieron cargar las facturas.");
      setFilas([]);
    }
  }, [user]);

  useEffect(() => {
    if (esAdmin) load();
  }, [esAdmin, load]);

  if (ready && !esAdmin) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-16 text-center">
        <ShieldCheck className="size-10 text-muted-foreground/50" />
        <p className="text-sm text-muted-foreground">
          Esta vista es solo para el gestor (configura tu email en{" "}
          <code className="rounded bg-muted px-1">ADMIN_EMAILS</code>).
        </p>
      </div>
    );
  }

  async function marcar(fila: Fila, verificada: boolean) {
    if (!user) return;
    setMarcando(fila.invoice.id);
    try {
      const res = await fetch("/api/admin/facturas", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: user.email, id: fila.invoice.id, verificada }),
      });
      const data = (await res.json()) as { invoice?: Invoice; error?: string };
      if (!res.ok || !data.invoice) throw new Error(data.error || "Error");
      setFilas((prev) =>
        prev?.map((x) => (x.invoice.id === fila.invoice.id ? { ...x, invoice: data.invoice! } : x)) ?? null
      );
      toast.success(verificada ? "Factura verificada." : "Verificación retirada.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo actualizar.");
    } finally {
      setMarcando(null);
    }
  }

  const todas = filas ?? [];
  const pendientes = todas.filter((x) => requiereVerificacion(x.invoice) && x.invoice.estado !== "verificada");
  const verificadas = todas.filter((x) => x.invoice.estado === "verificada");
  const enAeat = todas.filter((x) => !requiereVerificacion(x.invoice));

  const visibles =
    filtro === "pendientes" ? pendientes
    : filtro === "verificadas" ? verificadas
    : filtro === "verifactu" ? enAeat
    : todas;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <ShieldCheck className="size-6 text-primary" /> Verificación (gestor)
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Las VERI*FACTU ya constan en la AEAT; aquí se verifica el resto contra
          su documento original.
        </p>
      </div>

      {filas === null ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full rounded-lg" />
          ))}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {FILTROS.map((f) => {
              const n =
                f.id === "pendientes" ? pendientes.length
                : f.id === "verificadas" ? verificadas.length
                : f.id === "verifactu" ? enAeat.length
                : todas.length;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFiltro(f.id)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                    filtro === f.id
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"
                  )}
                >
                  {f.label} <span className="tabular-nums">({n})</span>
                </button>
              );
            })}
          </div>

          {visibles.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-16 text-center">
              <CheckCircle2 className="size-10 text-muted-foreground/50" />
              <p className="text-sm text-muted-foreground">
                {filtro === "pendientes"
                  ? "No hay facturas pendientes de verificar."
                  : "No hay facturas en este filtro."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Cliente</TableHead>
                    <TableHead>Número</TableHead>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Emisor</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead>Modo</TableHead>
                    <TableHead>Cuadre</TableHead>
                    <TableHead>Documento</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibles.map((fila) => {
                    const f = fila.invoice;
                    const modo = modoVerifactu(f.verifactu);
                    const cuadre = comprobarCuadre(f);
                    const necesita = requiereVerificacion(f);
                    return (
                      <TableRow key={f.id}>
                        <TableCell className="max-w-36 truncate text-muted-foreground" title={fila.email}>
                          {fila.email}
                        </TableCell>
                        <TableCell className="font-medium">
                          {f.serie ? `${f.serie}-` : ""}
                          {f.numero || "—"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {f.fechaExpedicion || "—"}
                        </TableCell>
                        <TableCell className="max-w-36 truncate">{f.emisor.nombre || "—"}</TableCell>
                        <TableCell className="text-right font-medium tabular-nums">
                          {eur(f.totalFactura, f.moneda)}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={modo === "verifactu" ? "default" : "secondary"}
                            className="text-[10px]"
                          >
                            {MODO_VERIFACTU_LABELS[modo]}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <ValidationBadge valid={cuadre.cuadra} okText="OK" badText="Descuadre" />
                        </TableCell>
                        <TableCell>
                          {f.archivoHash ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="gap-1.5"
                              onClick={() => setDoc(fila)}
                            >
                              <FileSearch className="size-4" /> Ver
                            </Button>
                          ) : (
                            <span className="text-xs text-muted-foreground">Sin archivo</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {f.estado === "verificada" ? (
                            <Badge className="bg-emerald-600 text-[10px] text-white">Verificada</Badge>
                          ) : necesita ? (
                            <Badge variant="outline" className="text-[10px] text-amber-700">
                              Pendiente
                            </Badge>
                          ) : (
                            <span className="text-xs text-muted-foreground">No requiere</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          {necesita &&
                            (f.estado === "verificada" ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="gap-1.5"
                                disabled={marcando === f.id}
                                onClick={() => marcar(fila, false)}
                              >
                                <Undo2 className="size-4" /> Quitar
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                className="gap-1.5"
                                disabled={marcando === f.id}
                                onClick={() => marcar(fila, true)}
                              >
                                {marcando === f.id ? (
                                  <Loader2 className="size-4 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="size-4" />
                                )}
                                Verificar
                              </Button>
                            ))}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </>
      )}

      {/* Visor del documento original */}
      <Dialog open={!!doc} onOpenChange={(o) => !o && setDoc(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              Documento de {doc?.invoice.serie ? `${doc.invoice.serie}-` : ""}
              {doc?.invoice.numero || "(sin número)"}
            </DialogTitle>
            <DialogDescription>
              {doc?.email} · {doc?.invoice.archivoNombre ?? "original"}
            </DialogDescription>
          </DialogHeader>
          {doc && user && (
            <DocViewer
              src={`/api/facturas/${doc.invoice.id}/archivo?email=${encodeURIComponent(user.email)}`}
              mime={doc.invoice.archivoMime ?? ""}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DocViewer({ src, mime }: { src: string; mime: string }) {
  if (mime === "application/pdf") {
    return <iframe src={src} title="Documento original" className="h-[70vh] w-full rounded-lg border" />;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="Documento original" className="max-h-[70vh] w-full rounded-lg border object-contain" />
  );
}
