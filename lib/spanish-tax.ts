// Constantes fiscales españolas.
// Las cifras deben verificarse contra el BOE antes de la entrega (cambios
// normativos en curso). Fuentes: arts. 90-91 LIVA, Ley 35/2006 IRPF,
// arts. 154-163 LIVA (recargo), Ley 20/1991 (IGIC).

export const IVA_RATES = [21, 10, 4, 0] as const; // % IVA peninsular / Baleares
export const IGIC_RATES = [7, 3, 9.5, 15, 0, 20] as const; // % IGIC Canarias

export const IRPF_RATES = {
  general: 15, // actividades profesionales
  nuevoAutonomo: 7, // alta + 2 ejercicios siguientes
  alquilerLocal: 19, // arrendamiento de inmuebles urbanos
  agricola: 2,
  ganadero: 1,
} as const;

// Recargo de equivalencia (se SUMA al IVA en facturas a minoristas)
export const RECARGO_EQUIVALENCIA = {
  21: 5.2,
  10: 1.4,
  4: 0.5,
  tabaco: 1.75,
} as const;

// Etiquetas legibles para los tipos de IRPF (para selects de la UI)
export const IRPF_LABELS: Record<number, string> = {
  15: "15 % general (profesionales)",
  7: "7 % nuevo autónomo",
  19: "19 % alquiler de local",
  2: "2 % agrícola",
  1: "1 % ganadero de engorde",
};

// Etiquetas de los tipos de impuesto territorial
export const TAX_KIND_LABELS: Record<string, string> = {
  IVA: "IVA (Península/Baleares)",
  IGIC: "IGIC (Canarias)",
  IPSI: "IPSI (Ceuta/Melilla)",
  NONE: "Sin impuesto",
};

// --- VERI*FACTU (RD 1007/2023) ---
// Un SIF puede operar en modo VERI*FACTU (remite los registros a la AEAT y la
// factura lleva QR + leyenda "VERI*FACTU" / "Factura verificable en la sede
// electrónica de la AEAT") o en modo NO VERI*FACTU (QR sin leyenda; los
// registros se conservan en el sistema del emisor, no en Hacienda).
// Para la gestoría la distinción importa: las VERI*FACTU ya constan en la
// AEAT y no requieren verificación del contable; las demás sí.
export type ModoVerifactu = "verifactu" | "no_verifactu" | "sin_qr";

export function modoVerifactu(
  v?: { qrPresente: boolean; leyenda?: string | null } | null
): ModoVerifactu {
  if (!v?.qrPresente) return "sin_qr";
  return v.leyenda ? "verifactu" : "no_verifactu";
}

export const MODO_VERIFACTU_LABELS: Record<ModoVerifactu, string> = {
  verifactu: "VERI*FACTU",
  no_verifactu: "No VERI*FACTU",
  sin_qr: "Sin QR tributario",
};

// Devuelve el tipo de recargo de equivalencia que corresponde a un tipo de IVA.
export function recargoParaIva(tipoIva: number): number | null {
  if (tipoIva === 21) return RECARGO_EQUIVALENCIA[21];
  if (tipoIva === 10) return RECARGO_EQUIVALENCIA[10];
  if (tipoIva === 4) return RECARGO_EQUIVALENCIA[4];
  return null;
}

// Tipos válidos según el impuesto territorial.
export function tiposPorImpuesto(taxKind: string): readonly number[] {
  return taxKind === "IGIC" ? IGIC_RATES : IVA_RATES;
}
