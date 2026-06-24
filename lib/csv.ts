// Exportación de facturas a CSV (compatible con Excel español: delimitador ";"
// y decimales con coma).

import type { Invoice } from "./types";

const DELIM = ";";

function cell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return value.toFixed(2).replace(".", ",");
  if (typeof value === "boolean") return value ? "sí" : "no";
  const s = String(value);
  // Escapa comillas y envuelve si hay delimitador, comillas o saltos de línea.
  if (/[";\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

const COLUMNS: { header: string; get: (f: Invoice) => string | number | boolean | null | undefined }[] = [
  { header: "Número", get: (f) => f.numero },
  { header: "Serie", get: (f) => f.serie },
  { header: "Tipo", get: (f) => f.tipoDocumento },
  { header: "Impuesto", get: (f) => f.taxKind },
  { header: "Fecha expedición", get: (f) => f.fechaExpedicion },
  { header: "Emisor", get: (f) => f.emisor.nombre },
  { header: "NIF emisor", get: (f) => f.emisor.nif },
  { header: "Receptor", get: (f) => f.receptor.nombre },
  { header: "NIF receptor", get: (f) => f.receptor.nif },
  { header: "Suma bases", get: (f) => f.sumaBases },
  { header: "Cuota IVA", get: (f) => f.sumaCuotasIva },
  { header: "Recargo", get: (f) => f.sumaRecargo },
  { header: "Retención IRPF", get: (f) => f.totalRetencion },
  { header: "Suplidos", get: (f) => f.totalSuplidos },
  { header: "Total", get: (f) => f.totalFactura },
  { header: "Inversión SP", get: (f) => f.flags.inversionSujetoPasivo },
  { header: "Exenta", get: (f) => f.flags.operacionExenta },
  { header: "Intracomunitaria", get: (f) => f.flags.intracomunitaria },
  { header: "Recargo equiv.", get: (f) => f.flags.recargoEquivalencia },
];

export function facturasToCsv(facturas: Invoice[]): string {
  const head = COLUMNS.map((c) => cell(c.header)).join(DELIM);
  const rows = facturas.map((f) => COLUMNS.map((c) => cell(c.get(f))).join(DELIM));
  // BOM para que Excel detecte UTF-8 (acentos correctos).
  return "﻿" + [head, ...rows].join("\r\n");
}

export function downloadCsv(facturas: Invoice[], filename = "facturas.csv") {
  const blob = new Blob([facturasToCsv(facturas)], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
