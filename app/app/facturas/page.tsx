"use client";

import { useState } from "react";
import Link from "next/link";
import { Download, FileCode2, Files, FileSearch, Receipt, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { ValidationBadge } from "@/components/ValidationBadge";
import { useStore } from "@/lib/store";
import { downloadCsv } from "@/lib/csv";
import { downloadAsientosCsv, downloadFacturae } from "@/lib/export/contable";
import { construirAsiento, construirLibroRegistro, tipoEntidad } from "@/lib/accounting";
import { comprobarCuadre, validarIdentificador } from "@/lib/validators";
import { MODO_VERIFACTU_LABELS, modoVerifactu } from "@/lib/spanish-tax";
import { cn } from "@/lib/utils";
import type { EmpresaData, Invoice } from "@/lib/types";

function eur(n: number, moneda = "EUR") {
  try {
    return new Intl.NumberFormat("es-ES", { style: "currency", currency: moneda || "EUR" }).format(n || 0);
  } catch {
    return `${(n || 0).toFixed(2)} €`;
  }
}

function menciones(f: Invoice): string[] {
  const m: string[] = [];
  if (f.flags.inversionSujetoPasivo) m.push("ISP");
  if (f.flags.operacionExenta) m.push("Exenta");
  if (f.flags.intracomunitaria) m.push("Intracom.");
  if (f.flags.recargoEquivalencia) m.push("Recargo eq.");
  if (f.taxKind !== "IVA") m.push(f.taxKind);
  // VERI*FACTU = QR con leyenda (ya consta en la AEAT); QR sin leyenda = SIF
  // en modo NO VERI*FACTU, pendiente de verificación del contable.
  const modo = modoVerifactu(f.verifactu);
  if (modo !== "sin_qr") m.push(MODO_VERIFACTU_LABELS[modo]);
  return m;
}

export default function FacturasPage() {
  const { facturas, empresa, removeFactura, addFactura } = useStore();
  const [detail, setDetail] = useState<Invoice | null>(null);

  async function handleRemove(f: Invoice) {
    try {
      await removeFactura(f.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo eliminar.");
      return;
    }
    toast.success("Factura eliminada.", {
      action: {
        label: "Deshacer",
        onClick: () =>
          addFactura(f).catch(() => toast.error("No se pudo restaurar la factura.")),
      },
    });
  }

  function handleExport() {
    if (facturas.length === 0) {
      toast.error("No hay facturas para exportar.");
      return;
    }
    downloadCsv(facturas);
    toast.success("CSV exportado.");
  }

  function handleExportContable() {
    if (facturas.length === 0) {
      toast.error("No hay facturas para exportar.");
      return;
    }
    downloadAsientosCsv(facturas, empresa);
    const sociedad = empresa ? tipoEntidad(empresa.nif).sociedad : true;
    toast.success(sociedad ? "Asientos exportados (CSV)." : "Libro registro exportado (CSV).");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <Files className="size-6 text-primary" /> Mis facturas
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {facturas.length} factura{facturas.length === 1 ? "" : "s"} guardada
            {facturas.length === 1 ? "" : "s"}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={handleExport} className="gap-1.5">
            <Download className="size-4" /> CSV
          </Button>
          <Button variant="outline" onClick={handleExportContable} className="gap-1.5">
            <Receipt className="size-4" /> Contabilidad
          </Button>
          <Link href="/app/subir" className={cn(buttonVariants(), "gap-1.5")}>
            <Upload className="size-4" /> Subir
          </Link>
        </div>
      </div>

      {facturas.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-16 text-center">
          <Files className="size-10 text-muted-foreground/50" />
          <p className="text-sm text-muted-foreground">
            Todavía no has guardado ninguna factura.
          </p>
          <Link href="/app/subir" className={cn(buttonVariants({ variant: "outline" }), "gap-1.5")}>
            <Upload className="size-4" /> Subir la primera
          </Link>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Número</TableHead>
                <TableHead>Fecha</TableHead>
                <TableHead>Emisor</TableHead>
                <TableHead>Menciones</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Cuadre</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {facturas.map((f) => {
                const cuadre = comprobarCuadre(f);
                const tags = menciones(f);
                return (
                  <TableRow
                    key={f.id}
                    className="cursor-pointer"
                    onClick={() => setDetail(f)}
                  >
                    <TableCell className="font-medium">
                      {f.serie ? `${f.serie}-` : ""}
                      {f.numero || "—"}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {f.fechaExpedicion || "—"}
                    </TableCell>
                    <TableCell className="max-w-40 truncate">{f.emisor.nombre || "—"}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {tags.length === 0 ? (
                          <span className="text-xs text-muted-foreground">—</span>
                        ) : (
                          tags.map((t) => (
                            <Badge key={t} variant="secondary" className="text-[10px]">
                              {t}
                            </Badge>
                          ))
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {eur(f.totalFactura, f.moneda)}
                    </TableCell>
                    <TableCell>
                      <ValidationBadge valid={cuadre.cuadra} okText="OK" badText="Descuadre" />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label="Eliminar"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemove(f);
                        }}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <FacturaDetailDialog factura={detail} empresa={empresa} onClose={() => setDetail(null)} />
    </div>
  );
}

function FacturaDetailDialog({
  factura,
  empresa,
  onClose,
}: {
  factura: Invoice | null;
  empresa: EmpresaData | null;
  onClose: () => void;
}) {
  const { user } = useStore();
  if (!factura) return null;
  const f = factura;
  const cuadre = comprobarCuadre(f);
  const emisorVal = f.emisor.nif ? validarIdentificador(f.emisor.nif).valido : null;
  const entidad = empresa ? tipoEntidad(empresa.nif) : null;
  const sociedad = entidad?.sociedad ?? true;
  const asiento = sociedad ? construirAsiento(f, empresa) : null;
  const registro = !sociedad ? construirLibroRegistro(f) : null;

  return (
    <Dialog open={!!factura} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            Factura {f.serie ? `${f.serie}-` : ""}
            {f.numero || "(sin número)"}
          </DialogTitle>
          <DialogDescription>
            {f.tipoDocumento} · {f.taxKind} · {f.fechaExpedicion || "sin fecha"}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <DetailParty title="Emisor" nombre={f.emisor.nombre} nif={f.emisor.nif} valid={emisorVal} />
            <DetailParty title="Receptor" nombre={f.receptor.nombre} nif={f.receptor.nif} valid={f.receptor.nif ? validarIdentificador(f.receptor.nif).valido : null} />
          </div>

          {f.desglose.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-medium text-muted-foreground">Desglose</p>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-right">Base</TableHead>
                    <TableHead className="text-right">%</TableHead>
                    <TableHead className="text-right">Cuota</TableHead>
                    <TableHead className="text-right">Recargo</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {f.desglose.map((d, i) => (
                    <TableRow key={i}>
                      <TableCell className="text-right tabular-nums">{eur(d.baseImponible, f.moneda)}</TableCell>
                      <TableCell className="text-right tabular-nums">{d.tipoIva}%</TableCell>
                      <TableCell className="text-right tabular-nums">{eur(d.cuotaIva, f.moneda)}</TableCell>
                      <TableCell className="text-right tabular-nums">{d.cuotaRecargo ? eur(d.cuotaRecargo, f.moneda) : "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          <div className="space-y-1 rounded-lg border p-3">
            <DetailRow label="Suma de bases" value={eur(f.sumaBases, f.moneda)} />
            <DetailRow label="Cuota IVA/IGIC" value={eur(f.sumaCuotasIva, f.moneda)} />
            {f.sumaRecargo > 0 && <DetailRow label="Recargo equivalencia" value={eur(f.sumaRecargo, f.moneda)} />}
            {f.totalRetencion > 0 && <DetailRow label="Retención IRPF (−)" value={eur(f.totalRetencion, f.moneda)} />}
            {f.totalSuplidos > 0 && <DetailRow label="Suplidos" value={eur(f.totalSuplidos, f.moneda)} />}
            <div className="flex items-center justify-between border-t pt-1 font-semibold">
              <span>Total</span>
              <span className="tabular-nums">{eur(f.totalFactura, f.moneda)}</span>
            </div>
            <div className="pt-1">
              <ValidationBadge valid={cuadre.cuadra} okText="Cuadra ✓" badText={`Descuadre ${eur(cuadre.diferencia, f.moneda)}`} />
            </div>
          </div>

          {/* Contabilidad + exportación */}
          <div className="space-y-2 rounded-lg border p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Contabilidad</span>
              <Badge variant="secondary" className="text-[10px]">{entidad?.etiqueta ?? "—"}</Badge>
            </div>
            {f.esBienInversion && (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                Bien de inversión → inmovilizado (regularización de IVA a 5 años).
              </p>
            )}

            {asiento ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Cuenta</TableHead>
                      <TableHead>Concepto</TableHead>
                      <TableHead className="text-right">Debe</TableHead>
                      <TableHead className="text-right">Haber</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {asiento.apuntes.map((a, i) => (
                      <TableRow key={i}>
                        <TableCell className="font-mono text-xs">{a.cuenta}</TableCell>
                        <TableCell className="text-xs">{a.concepto}</TableCell>
                        <TableCell className="text-right tabular-nums">{a.debe ? eur(a.debe, f.moneda) : ""}</TableCell>
                        <TableCell className="text-right tabular-nums">{a.haber ? eur(a.haber, f.moneda) : ""}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                <div className="mt-1 flex justify-end">
                  <ValidationBadge
                    valid={asiento.cuadra}
                    okText={`Asiento cuadra (${eur(asiento.totalDebe, f.moneda)})`}
                    badText="Asiento descuadrado"
                  />
                </div>
              </div>
            ) : registro ? (
              <p className="text-xs text-muted-foreground">
                Autónomo: libro registro de facturas recibidas. IVA{" "}
                {registro.ivaDeducible ? "deducible" : "no deducible"}.
              </p>
            ) : null}

            <div className="flex flex-wrap gap-2 pt-1">
              {f.archivoHash && user && (
                <a
                  href={`/api/facturas/${f.id}/archivo?email=${encodeURIComponent(user.email)}`}
                  target="_blank"
                  rel="noreferrer"
                  className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1.5")}
                >
                  <FileSearch className="size-4" /> Original
                </a>
              )}
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={() => {
                  downloadFacturae(f);
                  toast.success("Facturae XML descargado.");
                }}
              >
                <FileCode2 className="size-4" /> Facturae (XML)
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={() => {
                  downloadAsientosCsv([f], empresa);
                  toast.success(sociedad ? "Asiento exportado (CSV)." : "Registro exportado (CSV).");
                }}
              >
                <Receipt className="size-4" /> {sociedad ? "Asiento" : "Registro"} (CSV)
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function DetailParty({
  title,
  nombre,
  nif,
  valid,
}: {
  title: string;
  nombre: string;
  nif: string;
  valid: boolean | null;
}) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs font-medium text-muted-foreground">{title}</p>
      <p className="font-medium">{nombre || "—"}</p>
      <div className="mt-1 flex items-center gap-2">
        <span className="text-xs text-muted-foreground">{nif || "—"}</span>
        <ValidationBadge valid={valid} />
      </div>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
