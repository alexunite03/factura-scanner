// Exportación contable: diario de asientos (sociedades) o libro registro de
// facturas recibidas (autónomos). CSV compatible con Excel español (delimitador
// ";", decimales con coma, BOM UTF-8) e importable en Odoo / contabilidad.

import type { EmpresaData, Invoice } from "../types";
import {
  construirAsiento,
  construirLibroRegistro,
  tipoEntidad,
} from "../accounting";
import { toFacturaeXml } from "./facturae";

const DELIM = ";";

function cell(v: string | number | boolean | null | undefined): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return v.toFixed(2).replace(".", ",");
  if (typeof v === "boolean") return v ? "sí" : "no";
  const s = String(v);
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(headers: string[], rows: (string | number | boolean | null)[][]): string {
  const head = headers.map(cell).join(DELIM);
  const body = rows.map((r) => r.map(cell).join(DELIM));
  return "﻿" + [head, ...body].join("\r\n");
}

// Diario de asientos (partida doble) — sociedades.
export function asientosToCsv(invoices: Invoice[], empresa: EmpresaData | null): string {
  const headers = ["Nº asiento", "Fecha", "Cuenta", "Concepto", "Debe", "Haber", "Documento", "NIF"];
  const rows: (string | number | null)[][] = [];
  invoices.forEach((inv, i) => {
    const asiento = construirAsiento(inv, empresa);
    const doc = `${inv.serie ? inv.serie + "-" : ""}${inv.numero}`;
    for (const ap of asiento.apuntes) {
      rows.push([
        i + 1,
        asiento.fecha,
        ap.cuenta,
        ap.concepto,
        ap.debe || null,
        ap.haber || null,
        doc,
        inv.emisor.nif,
      ]);
    }
  });
  return toCsv(headers, rows);
}

// Libro registro de facturas recibidas — autónomos.
export function libroRegistroToCsv(invoices: Invoice[]): string {
  const headers = [
    "Fecha",
    "Número",
    "Proveedor",
    "NIF",
    "Base",
    "% IVA",
    "Cuota IVA",
    "% IRPF",
    "Retención",
    "Total",
    "IVA deducible",
    "Bien inversión",
  ];
  const rows = invoices.map((inv) => {
    const r = construirLibroRegistro(inv);
    return [
      r.fecha,
      r.numero,
      r.proveedor,
      r.nif,
      r.base,
      r.tipoIva,
      r.cuotaIva,
      r.tipoIrpf,
      r.retencion,
      r.total,
      r.ivaDeducible,
      r.bienInversion,
    ];
  });
  return toCsv(headers, rows);
}

// Elige el formato según el tipo de empresa (sociedad vs autónomo).
export function exportContableCsv(invoices: Invoice[], empresa: EmpresaData | null): {
  csv: string;
  filename: string;
} {
  const sociedad = empresa ? tipoEntidad(empresa.nif).sociedad : true;
  return sociedad
    ? { csv: asientosToCsv(invoices, empresa), filename: "asientos.csv" }
    : { csv: libroRegistroToCsv(invoices), filename: "libro-registro.csv" };
}

// --- descargas en el navegador ---

export function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: `${mime};charset=utf-8;` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadFacturae(inv: Invoice) {
  const name = `facturae-${(inv.serie || "") + inv.numero || inv.id}`.replace(/[^\w-]/g, "_");
  downloadText(`${name}.xml`, toFacturaeXml(inv), "application/xml");
}

export function downloadAsientosCsv(invoices: Invoice[], empresa: EmpresaData | null) {
  const { csv, filename } = exportContableCsv(invoices, empresa);
  downloadText(filename, csv, "text/csv");
}
