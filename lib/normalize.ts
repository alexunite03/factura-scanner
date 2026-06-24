// Normaliza el JSON crudo de la IA a un ExtractedInvoice bien formado.
// La IA puede devolver campos a null, ausentes o con tipos raros; aquí se
// garantizan defaults seguros para que la UI nunca reciba datos inconsistentes.

import type {
  DocType,
  ExtractedInvoice,
  Invoice,
  Party,
  TaxBreakdown,
  TaxKind,
} from "./types";
import { recalcularTotales, round2 } from "./validators";

function num(v: unknown): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    // Acepta "1.234,56" o "1234.56"; quita símbolos y separadores de miles.
    const limpio = v
      .replace(/[€$\s]/g, "")
      .replace(/\.(?=\d{3}(\D|$))/g, "")
      .replace(",", ".");
    const n = parseFloat(limpio);
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = num(v);
  return n;
}

function str(v: unknown): string {
  if (typeof v === "string") return v;
  if (typeof v === "number") return String(v);
  return "";
}

function strOrNull(v: unknown): string | null {
  const s = str(v).trim();
  return s === "" ? null : s;
}

function bool(v: unknown): boolean {
  return v === true || v === "true";
}

// Sanea una cuenta del PGC sugerida: solo dígitos, debe empezar por 6 (gasto)
// o 2 (inmovilizado). Si no, cae a 600 (compras).
function sanitizeCuenta(v: unknown): string {
  const d = String(v ?? "").replace(/\D/g, "");
  return /^[26]\d{2,7}$/.test(d) ? d : "600";
}

function party(raw: unknown): Party {
  const p = (raw ?? {}) as Record<string, unknown>;
  return {
    nombre: str(p.nombre),
    nif: str(p.nif),
    nifIva: strOrNull(p.nifIva),
    domicilio: strOrNull(p.domicilio),
    cp: strOrNull(p.cp),
    municipio: strOrNull(p.municipio),
    provincia: strOrNull(p.provincia),
    pais: strOrNull(p.pais) ?? "España",
  };
}

const DOC_TYPES: DocType[] = ["ordinaria", "simplificada", "rectificativa"];
const TAX_KINDS: TaxKind[] = ["IVA", "IGIC", "IPSI", "NONE"];

export function normalizeExtraction(raw: unknown): ExtractedInvoice {
  const r = (raw ?? {}) as Record<string, unknown>;

  const tipoDocumento = DOC_TYPES.includes(r.tipoDocumento as DocType)
    ? (r.tipoDocumento as DocType)
    : "ordinaria";
  const taxKind = TAX_KINDS.includes(r.taxKind as TaxKind)
    ? (r.taxKind as TaxKind)
    : "IVA";

  const desglose: TaxBreakdown[] = Array.isArray(r.desglose)
    ? (r.desglose as unknown[]).map((d) => {
        const o = (d ?? {}) as Record<string, unknown>;
        return {
          baseImponible: num(o.baseImponible),
          tipoIva: num(o.tipoIva),
          cuotaIva: num(o.cuotaIva),
          tipoRecargo: numOrNull(o.tipoRecargo),
          cuotaRecargo: numOrNull(o.cuotaRecargo),
        };
      })
    : [];

  const lineas = Array.isArray(r.lineas)
    ? (r.lineas as unknown[]).map((l) => {
        const o = (l ?? {}) as Record<string, unknown>;
        return {
          descripcion: str(o.descripcion),
          cantidad: numOrNull(o.cantidad),
          precioUnitario: numOrNull(o.precioUnitario),
          descuento: numOrNull(o.descuento),
          baseLinea: numOrNull(o.baseLinea),
          tipoIva: numOrNull(o.tipoIva),
        };
      })
    : [];

  const suplidos = Array.isArray(r.suplidos)
    ? (r.suplidos as unknown[]).map((s) => {
        const o = (s ?? {}) as Record<string, unknown>;
        return { descripcion: str(o.descripcion), importe: num(o.importe) };
      })
    : [];

  const rRet = (r.retencion ?? null) as Record<string, unknown> | null;
  const retencion =
    rRet && (num(rRet.importe) !== 0 || num(rRet.baseRetencion) !== 0)
      ? {
          // Magnitud positiva: la retención se resta en el cuadre, no se suma.
          baseRetencion: Math.abs(num(rRet.baseRetencion)),
          tipo: num(rRet.tipo) || 15,
          importe: Math.abs(num(rRet.importe)),
        }
      : null;

  const rFlags = (r.flags ?? {}) as Record<string, unknown>;
  const flags = {
    inversionSujetoPasivo: bool(rFlags.inversionSujetoPasivo),
    inversionSujetoPasivoTexto: strOrNull(rFlags.inversionSujetoPasivoTexto),
    operacionExenta: bool(rFlags.operacionExenta),
    exencionArticulo: strOrNull(rFlags.exencionArticulo),
    intracomunitaria: bool(rFlags.intracomunitaria),
    recargoEquivalencia: bool(rFlags.recargoEquivalencia),
    regimenEspecial: (rFlags.regimenEspecial ?? null) as
      | "criterio_caja"
      | "rebu"
      | "agencias_viajes"
      | null,
    rectificativa: (rFlags.rectificativa ?? null) as ExtractedInvoice["flags"]["rectificativa"],
  };

  const rVf = (r.verifactu ?? {}) as Record<string, unknown>;
  const verifactu = {
    qrPresente: bool(rVf.qrPresente),
    qrUrl: strOrNull(rVf.qrUrl),
    huella: strOrNull(rVf.huella),
    leyenda: strOrNull(rVf.leyenda),
  };

  const rCont = (r.contabilidad ?? {}) as Record<string, unknown>;
  const cuentaSugerida = sanitizeCuenta(rCont.cuentaGastoSugerida);

  const base: ExtractedInvoice = {
    numero: str(r.numero),
    serie: strOrNull(r.serie),
    tipoDocumento,
    fechaExpedicion: str(r.fechaExpedicion),
    fechaOperacion: strOrNull(r.fechaOperacion),
    moneda: str(r.moneda) || "EUR",
    taxKind,
    emisor: party(r.emisor),
    receptor: party(r.receptor),
    lineas,
    desglose,
    retencion,
    suplidos,
    sumaBases: num(r.sumaBases),
    sumaCuotasIva: num(r.sumaCuotasIva),
    sumaRecargo: num(r.sumaRecargo),
    totalRetencion: num(r.totalRetencion),
    totalSuplidos: num(r.totalSuplidos),
    totalFactura: num(r.totalFactura),
    flags,
    verifactu,
    esBienInversion: bool(r.esBienInversion),
    cuentaGastoSugerida: cuentaSugerida,
    cuentaGastoNombre: strOrNull(rCont.cuentaGastoNombre),
    cuentaGastoJustificacion: strOrNull(rCont.justificacion),
    cuentaGasto: cuentaSugerida, // por defecto = la sugerida; el usuario la confirma/cambia
    cuentaProveedor: null, // se asigna al guardar (registro de terceros)
  };

  // El back-end RECALCULA las sumas derivadas (bases, cuotas, retención,
  // suplidos), pero PRESERVA el total impreso en la factura como "declarado":
  // así el cuadre compara el total real contra la suma del desglose. Si la IA
  // no extrajo total (0), se usa el calculado como respaldo. Un total negativo
  // es válido: las rectificativas por abono lo llevan.
  const t = recalcularTotales(base);
  const declarado =
    base.totalFactura !== 0 ? round2(base.totalFactura) : t.totalFactura;
  return {
    ...base,
    sumaBases: t.sumaBases,
    sumaCuotasIva: t.sumaCuotasIva,
    sumaRecargo: t.sumaRecargo,
    totalRetencion: t.totalRetencion,
    totalSuplidos: t.totalSuplidos,
    totalFactura: declarado,
  };
}

// Construye una Invoice completa (con metadatos de la app) lista para guardar.
// Recalcula las sumas derivadas pero conserva el total declarado por el usuario.
export function buildInvoice(extracted: ExtractedInvoice): Invoice {
  const t = recalcularTotales(extracted);
  return {
    ...extracted,
    sumaBases: t.sumaBases,
    sumaCuotasIva: t.sumaCuotasIva,
    sumaRecargo: t.sumaRecargo,
    totalRetencion: t.totalRetencion,
    totalSuplidos: t.totalSuplidos,
    id:
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `inv_${Date.now()}_${Math.random().toString(36).slice(2)}`,
    estado: "confirmada",
    creadaEn: new Date().toISOString(),
  };
}
