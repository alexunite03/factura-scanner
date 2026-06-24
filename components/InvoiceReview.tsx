"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Circle,
  Plus,
  Save,
  Trash2,
  ListChecks,
} from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ConceptCard } from "@/components/ConceptCard";
import { ValidationBadge } from "@/components/ValidationBadge";
import { cn } from "@/lib/utils";
import {
  comprobarCuadre,
  recalcularTotales,
  validarIdentificador,
} from "@/lib/validators";
import { buildInvoice } from "@/lib/normalize";
import { TAX_KIND_LABELS, modoVerifactu } from "@/lib/spanish-tax";
import { CAMPOS_QR, type AeatQrData } from "@/lib/qr";
import {
  EXCEPCIONES_BIEN_INVERSION,
  UMBRAL_BIEN_INVERSION,
  tipoEntidad,
} from "@/lib/accounting";
import type {
  EmpresaData,
  ExtractedInvoice,
  FieldStatus,
  Invoice,
  TaxBreakdown,
} from "@/lib/types";

const DOC_OPTIONS = [
  { value: "ordinaria", label: "Ordinaria" },
  { value: "simplificada", label: "Simplificada (ticket)" },
  { value: "rectificativa", label: "Rectificativa" },
];
const TAX_OPTIONS = Object.entries(TAX_KIND_LABELS).map(([value, label]) => ({
  value,
  label,
}));

const REQUIRED = [
  "tipoDocumento",
  "numero",
  "fechaExpedicion",
  "emisor.nombre",
  "emisor.nif",
  "receptor.nombre",
  "receptor.nif",
  "impuestos",
  "totales",
];

// Claves de todos los campos/secciones que se pueden aceptar (para "Aceptar todo").
const ALL_KEYS = [
  ...REQUIRED,
  "serie",
  "fechaOperacion",
  "taxKind",
  "emisor.domicilio",
  "receptor.domicilio",
  "conceptos",
  "menciones",
];

function eur(n: number, moneda = "EUR") {
  try {
    return new Intl.NumberFormat("es-ES", {
      style: "currency",
      currency: moneda || "EUR",
    }).format(n || 0);
  } catch {
    return `${(n || 0).toFixed(2)} ${moneda}`;
  }
}

export function InvoiceReview({
  extracted,
  empresa,
  qr,
  onSave,
}: {
  extracted: ExtractedInvoice;
  empresa: EmpresaData | null;
  qr?: AeatQrData | null;
  onSave: (invoice: Invoice) => void;
}) {
  const [draft, setDraft] = useState<ExtractedInvoice>(() => {
    const d: ExtractedInvoice = structuredClone(extracted);
    // Pre-rellenar receptor con "mi empresa" si la IA no lo extrajo.
    if (empresa && !d.receptor.nif && !d.receptor.nombre) {
      d.receptor = {
        nombre: empresa.nombre,
        nif: empresa.nif,
        nifIva: null,
        domicilio: empresa.domicilio ?? null,
        cp: empresa.cp ?? null,
        municipio: empresa.municipio ?? null,
        provincia: empresa.provincia ?? null,
        pais: empresa.pais ?? "España",
      };
    }
    return d;
  });
  // Los campos confirmados por el QR tributario nacen ya aceptados: su valor
  // viene de la URL del QR (determinista), no del OCR de la IA.
  const [statuses, setStatuses] = useState<Record<string, FieldStatus>>(() =>
    qr ? Object.fromEntries(CAMPOS_QR.map((k) => [k, "aceptado" as FieldStatus])) : {}
  );

  const totales = recalcularTotales(draft);
  const cuadre = comprobarCuadre(draft);
  const emisorVal = draft.emisor.nif ? validarIdentificador(draft.emisor.nif).valido : null;
  const receptorVal = draft.receptor.nif
    ? validarIdentificador(draft.receptor.nif).valido
    : null;
  // Contabilidad: tipo de "mi empresa" (receptor) y si la compra puede ser bien
  // de inversión (supera el umbral del art. 108 LIVA).
  const entidad = draft.receptor.nif ? tipoEntidad(draft.receptor.nif) : null;
  const inversionable = totales.sumaBases >= UMBRAL_BIEN_INVERSION;

  // --- helpers de estado ---
  const statusOf = (k: string): FieldStatus => statuses[k] ?? "pendiente";
  const reviewed = (k: string) => statusOf(k) !== "pendiente";
  const mark = (k: string, s: FieldStatus) =>
    setStatuses((prev) => ({ ...prev, [k]: s }));

  // --- getters / setters de campos escalares (string) ---
  function getScalar(path: string): string {
    if (path.startsWith("emisor.")) {
      const f = path.slice(7) as keyof typeof draft.emisor;
      return (draft.emisor[f] as string) ?? "";
    }
    if (path.startsWith("receptor.")) {
      const f = path.slice(9) as keyof typeof draft.receptor;
      return (draft.receptor[f] as string) ?? "";
    }
    return ((draft as unknown as Record<string, unknown>)[path] as string) ?? "";
  }
  function setScalar(path: string, value: string) {
    setDraft((prev) => {
      const next = {
        ...prev,
        emisor: { ...prev.emisor },
        receptor: { ...prev.receptor },
      } as ExtractedInvoice;
      if (path.startsWith("emisor.")) {
        (next.emisor as unknown as Record<string, unknown>)[path.slice(7)] = value;
      } else if (path.startsWith("receptor.")) {
        (next.receptor as unknown as Record<string, unknown>)[path.slice(9)] = value;
      } else {
        (next as unknown as Record<string, unknown>)[path] = value;
      }
      return next;
    });
    mark(path, "editado");
  }

  // ConceptCard helper para campos escalares.
  function field(
    path: string,
    label: string,
    opts?: {
      type?: "text" | "number" | "date";
      options?: { value: string; label: string }[];
      valid?: boolean | null;
      hint?: string;
    }
  ) {
    return (
      <ConceptCard
        key={path}
        label={label}
        value={getScalar(path)}
        status={statusOf(path)}
        valid={opts?.valid ?? null}
        type={opts?.type}
        options={opts?.options}
        hint={opts?.hint}
        onAccept={() => mark(path, "aceptado")}
        onChange={(v) => setScalar(path, v)}
      />
    );
  }

  // --- desglose ---
  function updateDesglose(i: number, patch: Partial<TaxBreakdown>) {
    setDraft((prev) => ({
      ...prev,
      desglose: prev.desglose.map((d, idx) => (idx === i ? { ...d, ...patch } : d)),
    }));
  }
  function addDesglose() {
    setDraft((prev) => ({
      ...prev,
      desglose: [
        ...prev.desglose,
        { baseImponible: 0, tipoIva: 21, cuotaIva: 0, tipoRecargo: null, cuotaRecargo: null },
      ],
    }));
  }
  function removeDesglose(i: number) {
    setDraft((prev) => ({ ...prev, desglose: prev.desglose.filter((_, idx) => idx !== i) }));
  }

  // --- suplidos ---
  function addSuplido() {
    setDraft((prev) => ({
      ...prev,
      suplidos: [...prev.suplidos, { descripcion: "", importe: 0 }],
    }));
  }
  function removeSuplido(i: number) {
    setDraft((prev) => ({ ...prev, suplidos: prev.suplidos.filter((_, idx) => idx !== i) }));
  }

  // --- retención ---
  function toggleRetencion() {
    setDraft((prev) => ({
      ...prev,
      retencion: prev.retencion
        ? null
        : { baseRetencion: totales.sumaBases, tipo: 15, importe: 0 },
    }));
  }

  // --- conceptos / líneas ---
  function removeLinea(i: number) {
    setDraft((prev) => ({ ...prev, lineas: prev.lineas.filter((_, idx) => idx !== i) }));
  }

  // --- menciones / flags ---
  function toggleFlag(key: keyof ExtractedInvoice["flags"]) {
    setDraft((prev) => ({
      ...prev,
      flags: { ...prev.flags, [key]: !prev.flags[key] },
    }));
  }

  function toggleBienInversion() {
    setDraft((prev) => ({ ...prev, esBienInversion: !prev.esBienInversion }));
  }

  const allReady = REQUIRED.every(reviewed);

  function acceptAll() {
    setStatuses((prev) => {
      const next = { ...prev };
      for (const k of ALL_KEYS) if (!next[k]) next[k] = "aceptado";
      return next;
    });
  }

  function handleSave() {
    onSave(buildInvoice({ ...draft, ...totales, totalFactura: draft.totalFactura }));
  }

  const num = (v: number | null | undefined) => (v === null || v === undefined ? "" : v);
  const toNum = (s: string): number => (s === "" ? 0 : parseFloat(s) || 0);
  const toNumOrNull = (s: string): number | null => (s === "" ? null : parseFloat(s) || 0);

  return (
    <div className="space-y-4">
      {qr && (
        <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-300">
          <strong>QR tributario leído</strong> (
          {qr.modo === "verifactu" ? "VERI*FACTU" : "No VERI*FACTU"}): NIF emisor,
          número, fecha y total se han rellenado desde el QR y nacen aceptados.
          {qr.modo === "verifactu"
            ? " La factura ya consta en la AEAT."
            : " Pendiente de verificación del contable."}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Revisa y confirma cada dato. Acepta{" "}
          <CheckCircle2 className="inline size-3.5 text-emerald-600" /> o edita{" "}
          cada campo.
        </p>
        <Button variant="outline" size="sm" onClick={acceptAll} className="gap-1.5">
          <ListChecks className="size-4" /> Aceptar todo
        </Button>
      </div>

      <Accordion
        type="multiple"
        defaultValue={["tipo", "emisor", "receptor", "impuestos", "totales"]}
        className="rounded-xl border bg-card px-4"
      >
        {/* 1. Tipo y fechas */}
        <Section id="tipo" title="Tipo y fechas" done={["tipoDocumento", "numero", "fechaExpedicion"].every(reviewed)}>
          <div className="grid gap-2 sm:grid-cols-2">
            {field("tipoDocumento", "Tipo de documento", { options: DOC_OPTIONS })}
            {field("taxKind", "Impuesto territorial", { options: TAX_OPTIONS })}
            {field("numero", "Número")}
            {field("serie", "Serie")}
            {field("fechaExpedicion", "Fecha de expedición", { type: "date" })}
            {field("fechaOperacion", "Fecha de operación", { type: "date" })}
          </div>
        </Section>

        {/* 2. Emisor */}
        <Section id="emisor" title="Emisor" done={["emisor.nombre", "emisor.nif"].every(reviewed)}>
          <div className="grid gap-2 sm:grid-cols-2">
            {field("emisor.nombre", "Nombre / razón social")}
            {field("emisor.nif", "NIF / CIF", { valid: emisorVal })}
            {field("emisor.domicilio", "Domicilio")}
          </div>
        </Section>

        {/* 3. Receptor */}
        <Section
          id="receptor"
          title="Receptor (mi empresa)"
          done={["receptor.nombre", "receptor.nif"].every(reviewed)}
        >
          <div className="grid gap-2 sm:grid-cols-2">
            {field("receptor.nombre", "Nombre / razón social")}
            {field("receptor.nif", "NIF / CIF", { valid: receptorVal })}
            {field("receptor.domicilio", "Domicilio")}
          </div>
        </Section>

        {/* 4. Conceptos */}
        <Section id="conceptos" title={`Conceptos (${draft.lineas.length})`} done={reviewed("conceptos")}>
          {draft.lineas.length === 0 ? (
            <p className="py-2 text-sm text-muted-foreground">
              No se detectaron líneas de detalle.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Descripción</TableHead>
                    <TableHead className="text-right">Cant.</TableHead>
                    <TableHead className="text-right">P. unit.</TableHead>
                    <TableHead className="text-right">Base</TableHead>
                    <TableHead className="text-right">% IVA</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {draft.lineas.map((l, i) => (
                    <TableRow key={i}>
                      <TableCell className="min-w-40">
                        <Input
                          className="h-8"
                          value={l.descripcion}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              lineas: p.lineas.map((x, idx) =>
                                idx === i ? { ...x, descripcion: e.target.value } : x
                              ),
                            }))
                          }
                        />
                      </TableCell>
                      <NumberCell
                        value={num(l.cantidad)}
                        onChange={(v) =>
                          setDraft((p) => ({
                            ...p,
                            lineas: p.lineas.map((x, idx) =>
                              idx === i ? { ...x, cantidad: toNumOrNull(v) } : x
                            ),
                          }))
                        }
                      />
                      <NumberCell
                        value={num(l.precioUnitario)}
                        onChange={(v) =>
                          setDraft((p) => ({
                            ...p,
                            lineas: p.lineas.map((x, idx) =>
                              idx === i ? { ...x, precioUnitario: toNumOrNull(v) } : x
                            ),
                          }))
                        }
                      />
                      <NumberCell
                        value={num(l.baseLinea)}
                        onChange={(v) =>
                          setDraft((p) => ({
                            ...p,
                            lineas: p.lineas.map((x, idx) =>
                              idx === i ? { ...x, baseLinea: toNumOrNull(v) } : x
                            ),
                          }))
                        }
                      />
                      <NumberCell
                        value={num(l.tipoIva)}
                        onChange={(v) =>
                          setDraft((p) => ({
                            ...p,
                            lineas: p.lineas.map((x, idx) =>
                              idx === i ? { ...x, tipoIva: toNumOrNull(v) } : x
                            ),
                          }))
                        }
                      />
                      <TableCell>
                        <Button size="icon-sm" variant="ghost" onClick={() => removeLinea(i)} aria-label="Eliminar línea">
                          <Trash2 className="size-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <AcceptBar status={statusOf("conceptos")} onAccept={() => mark("conceptos", "aceptado")} label="Aceptar conceptos" />
        </Section>

        {/* 5. Impuestos */}
        <Section id="impuestos" title="Impuestos" done={reviewed("impuestos")} required>
          {(draft.flags.inversionSujetoPasivo ||
            draft.flags.operacionExenta ||
            draft.flags.intracomunitaria) && (
            <p className="mb-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
              Operación sin IVA repercutido (inversión del sujeto pasivo, exención
              o intracomunitaria): la cuota debe ser 0.
            </p>
          )}

          <p className="mb-1 text-xs font-medium text-muted-foreground">
            Desglose por tipo (una fila por tipo de {draft.taxKind === "IGIC" ? "IGIC" : "IVA"})
          </p>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-right">Base</TableHead>
                  <TableHead className="text-right">% imp.</TableHead>
                  <TableHead className="text-right">Cuota</TableHead>
                  <TableHead className="text-right">% rec.</TableHead>
                  <TableHead className="text-right">Cuota rec.</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {draft.desglose.map((d, i) => (
                  <TableRow key={i}>
                    <NumberCell value={d.baseImponible} onChange={(v) => updateDesglose(i, { baseImponible: toNum(v) })} />
                    <NumberCell value={d.tipoIva} onChange={(v) => updateDesglose(i, { tipoIva: toNum(v) })} />
                    <NumberCell value={d.cuotaIva} onChange={(v) => updateDesglose(i, { cuotaIva: toNum(v) })} />
                    <NumberCell value={num(d.tipoRecargo)} onChange={(v) => updateDesglose(i, { tipoRecargo: toNumOrNull(v) })} />
                    <NumberCell value={num(d.cuotaRecargo)} onChange={(v) => updateDesglose(i, { cuotaRecargo: toNumOrNull(v) })} />
                    <TableCell>
                      <Button size="icon-sm" variant="ghost" onClick={() => removeDesglose(i)} aria-label="Eliminar fila">
                        <Trash2 className="size-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Button variant="outline" size="sm" className="mt-2 gap-1.5" onClick={addDesglose}>
            <Plus className="size-4" /> Añadir tipo
          </Button>

          {/* Retención */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">Retención IRPF</span>
            <Button variant="outline" size="xs" onClick={toggleRetencion}>
              {draft.retencion ? "Quitar" : "Añadir"}
            </Button>
          </div>
          {draft.retencion && (
            <div className="mt-2 grid grid-cols-3 gap-2">
              <LabeledNum
                label="Base"
                value={draft.retencion.baseRetencion}
                onChange={(v) =>
                  setDraft((p) => ({ ...p, retencion: { ...p.retencion!, baseRetencion: toNum(v) } }))
                }
              />
              <LabeledNum
                label="% IRPF"
                value={draft.retencion.tipo}
                onChange={(v) =>
                  setDraft((p) => ({ ...p, retencion: { ...p.retencion!, tipo: toNum(v) } }))
                }
              />
              <LabeledNum
                label="Importe (−)"
                value={draft.retencion.importe}
                onChange={(v) =>
                  setDraft((p) => ({ ...p, retencion: { ...p.retencion!, importe: toNum(v) } }))
                }
              />
            </div>
          )}

          {/* Suplidos */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              Suplidos (fuera de base, sin IVA ni IRPF)
            </span>
            <Button variant="outline" size="xs" className="gap-1" onClick={addSuplido}>
              <Plus className="size-3.5" /> Añadir
            </Button>
          </div>
          {draft.suplidos.map((s, i) => (
            <div key={i} className="mt-2 flex items-center gap-2">
              <Input
                className="h-8 flex-1"
                placeholder="Descripción"
                value={s.descripcion}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    suplidos: p.suplidos.map((x, idx) =>
                      idx === i ? { ...x, descripcion: e.target.value } : x
                    ),
                  }))
                }
              />
              <Input
                className="h-8 w-28"
                type="number"
                step="0.01"
                value={s.importe}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    suplidos: p.suplidos.map((x, idx) =>
                      idx === i ? { ...x, importe: toNum(e.target.value) } : x
                    ),
                  }))
                }
              />
              <Button size="icon-sm" variant="ghost" onClick={() => removeSuplido(i)} aria-label="Eliminar suplido">
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))}

          <AcceptBar status={statusOf("impuestos")} onAccept={() => mark("impuestos", "aceptado")} label="Aceptar impuestos" />
        </Section>

        {/* 6. Totales */}
        <Section id="totales" title="Totales y cuadre" done={reviewed("totales")} required>
          <div className="grid gap-2 sm:grid-cols-2">
            <SummaryRow label="Suma de bases" value={eur(totales.sumaBases, draft.moneda)} />
            <SummaryRow label="Suma de cuotas IVA/IGIC" value={eur(totales.sumaCuotasIva, draft.moneda)} />
            <SummaryRow label="Suma recargo equivalencia" value={eur(totales.sumaRecargo, draft.moneda)} />
            <SummaryRow label="Retención IRPF (−)" value={eur(totales.totalRetencion, draft.moneda)} />
            <SummaryRow label="Suplidos" value={eur(totales.totalSuplidos, draft.moneda)} />
            <SummaryRow label="Total calculado" value={eur(cuadre.totalCalculado, draft.moneda)} strong />
          </div>

          <div className="mt-3 flex flex-wrap items-end gap-3 rounded-lg border bg-muted/40 p-3">
            <div className="space-y-1">
              <span className="text-xs font-medium text-muted-foreground">
                Total declarado en la factura
              </span>
              <Input
                type="number"
                step="0.01"
                className="h-9 w-40 text-base font-semibold"
                value={draft.totalFactura}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, totalFactura: toNum(e.target.value) }))
                }
              />
            </div>
            <div className="pb-1.5">
              <ValidationBadge
                valid={cuadre.cuadra}
                okText="Cuadra ✓"
                badText={`Descuadre de ${eur(cuadre.diferencia, draft.moneda)}`}
              />
            </div>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Regla: Total = Σ base + Σ cuota IVA + Σ recargo − retención IRPF + suplidos
            (tolerancia ±0,01 €).
          </p>

          <AcceptBar status={statusOf("totales")} onAccept={() => mark("totales", "aceptado")} label="Aceptar totales" />
        </Section>

        {/* 7. Menciones */}
        <Section id="menciones" title="Menciones especiales" done={reviewed("menciones")}>
          <div className="flex flex-wrap gap-2">
            <FlagToggle label="Inversión sujeto pasivo" on={draft.flags.inversionSujetoPasivo} onClick={() => toggleFlag("inversionSujetoPasivo")} />
            <FlagToggle label="Operación exenta (art. 20)" on={draft.flags.operacionExenta} onClick={() => toggleFlag("operacionExenta")} />
            <FlagToggle label="Intracomunitaria (art. 25)" on={draft.flags.intracomunitaria} onClick={() => toggleFlag("intracomunitaria")} />
            <FlagToggle label="Recargo de equivalencia" on={draft.flags.recargoEquivalencia} onClick={() => toggleFlag("recargoEquivalencia")} />
          </div>
          {modoVerifactu(draft.verifactu) === "verifactu" && (
            <p className="mt-3 rounded-md bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
              VERI*FACTU detectado{draft.verifactu?.leyenda ? `: “${draft.verifactu.leyenda}”` : ""}.
              Esta factura ya consta en la AEAT: no requiere verificación del contable.
            </p>
          )}
          {modoVerifactu(draft.verifactu) === "no_verifactu" && (
            <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
              QR tributario sin leyenda VERI*FACTU (SIF en modo NO VERI*FACTU):
              los registros no se remiten a la AEAT, así que el contable deberá
              verificarla.
            </p>
          )}
          <AcceptBar status={statusOf("menciones")} onAccept={() => mark("menciones", "aceptado")} label="Aceptar menciones" />
        </Section>

        {/* 8. Contabilidad */}
        <Section id="contabilidad" title="Contabilidad" done={reviewed("contabilidad")}>
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between rounded-md bg-muted/50 px-3 py-2">
              <span className="text-muted-foreground">Mi empresa (receptor)</span>
              <span className="font-medium">{entidad ? entidad.etiqueta : "—"}</span>
            </div>
            <p className="text-xs text-muted-foreground">
              {entidad?.sociedad
                ? "Sociedad: se contabiliza por partida doble con cuentas del PGC (proveedor, IVA soportado, gasto/inmovilizado…)."
                : "Autónomo: se anota en el libro registro de facturas recibidas."}
            </p>

            <div className="rounded-lg border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">Cuenta de gasto (PGC)</span>
                <Input
                  className="h-8 w-28 font-mono"
                  value={draft.cuentaGasto ?? ""}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, cuentaGasto: e.target.value.replace(/\D/g, "") }))
                  }
                />
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                {draft.cuentaGastoNombre ? (
                  <>
                    Sugerida por la IA:{" "}
                    <strong>
                      {draft.cuentaGastoSugerida} {draft.cuentaGastoNombre}
                    </strong>
                    {draft.cuentaGastoJustificacion ? ` — ${draft.cuentaGastoJustificacion}` : ""}.{" "}
                  </>
                ) : null}
                Cámbiala si no encaja con el concepto (por defecto 600 Compras).
              </p>
            </div>

            {inversionable && (
              <div className="rounded-lg border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">
                    ¿Bien de inversión? (base ≥ {UMBRAL_BIEN_INVERSION.toLocaleString("es-ES")} €)
                  </span>
                  <FlagToggle
                    label={draft.esBienInversion ? "Sí, es inversión" : "No, gasto corriente"}
                    on={!!draft.esBienInversion}
                    onClick={toggleBienInversion}
                  />
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  Si lo marcas, va a inmovilizado (cuenta 2xx) y su IVA se regulariza
                  durante 5 años (art. 107 LIVA). <strong>No</strong> son bienes de inversión,
                  aunque superen el umbral:
                </p>
                <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground">
                  {EXCEPCIONES_BIEN_INVERSION.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <AcceptBar status={statusOf("contabilidad")} onAccept={() => mark("contabilidad", "aceptado")} label="Aceptar contabilidad" />
        </Section>
      </Accordion>

      <div className="sticky bottom-0 flex items-center justify-between gap-3 rounded-xl border bg-background/95 p-3 backdrop-blur">
        <p className="text-sm text-muted-foreground">
          {allReady ? (
            <span className="flex items-center gap-1.5 text-emerald-600">
              <CheckCircle2 className="size-4" /> Todo revisado
            </span>
          ) : (
            `Faltan campos por aceptar (${REQUIRED.filter((k) => !reviewed(k)).length})`
          )}
        </p>
        <Button onClick={handleSave} disabled={!allReady} className="gap-2">
          <Save className="size-4" /> Guardar factura
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Subcomponentes
// ---------------------------------------------------------------------------

function Section({
  id,
  title,
  done,
  required,
  children,
}: {
  id: string;
  title: string;
  done: boolean;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <AccordionItem value={id}>
      <AccordionTrigger>
        <span className="flex items-center gap-2">
          {done ? (
            <CheckCircle2 className="size-4 text-emerald-600" />
          ) : (
            <Circle className={cn("size-4", required ? "text-amber-500" : "text-muted-foreground/40")} />
          )}
          {title}
        </span>
      </AccordionTrigger>
      <AccordionContent>
        <div className="pb-1">{children}</div>
      </AccordionContent>
    </AccordionItem>
  );
}

function NumberCell({
  value,
  onChange,
}: {
  value: number | string;
  onChange: (v: string) => void;
}) {
  return (
    <TableCell className="text-right">
      <Input
        type="number"
        step="0.01"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 w-24 text-right tabular-nums"
      />
    </TableCell>
  );
}

function LabeledNum({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: string) => void;
}) {
  return (
    <label className="space-y-1 text-xs font-medium text-muted-foreground">
      {label}
      <Input
        type="number"
        step="0.01"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 tabular-nums"
      />
    </label>
  );
}

function SummaryRow({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className={cn("flex items-center justify-between rounded-md px-2 py-1.5", strong && "bg-muted font-semibold")}>
      <span className={cn("text-sm", !strong && "text-muted-foreground")}>{label}</span>
      <span className="text-sm tabular-nums">{value}</span>
    </div>
  );
}

function AcceptBar({
  status,
  onAccept,
  label,
}: {
  status: FieldStatus;
  onAccept: () => void;
  label: string;
}) {
  return (
    <div className="mt-3 flex items-center gap-2 border-t pt-3">
      <Button
        size="sm"
        variant={status === "aceptado" ? "default" : "outline"}
        onClick={onAccept}
        className="gap-1.5"
      >
        <CheckCircle2 className="size-4" /> {label}
      </Button>
      {status === "aceptado" && <span className="text-xs text-emerald-600">Aceptado</span>}
    </div>
  );
}

function FlagToggle({
  label,
  on,
  onClick,
}: {
  label: string;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
        on
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"
      )}
    >
      {label}
    </button>
  );
}
