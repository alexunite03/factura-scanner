// Contabilización de la factura: del modelo extraído a apuntes del PGC.
//
// - Si "mi empresa" (el receptor) es SOCIEDAD (CIF) -> asiento por partida doble
//   con cuentas del Plan General Contable (PGC).
// - Si es PERSONA FÍSICA (autónomo) -> entrada de libro registro (sin partida
//   doble; estimación directa/módulos llevan libros registro, no contabilidad).
//
// Estas facturas son las que el cliente RECIBE (gastos/compras), por lo que el
// asiento es el típico de una factura recibida.

import type { EmpresaData, Invoice } from "./types";
import { limpiarId, round2, validarIdentificador } from "./validators";

// --- Cuentas PGC por defecto (configurables según la actividad) ---
export const PGC = {
  proveedores: "400000", // Proveedores (compras de bienes)
  acreedores: "410000", // Acreedores por prestaciones de servicios
  compras: "600000", // Compras de mercaderías / bienes corrientes
  servicios: "629000", // Otros servicios exteriores
  inmovilizado: "210000", // Inmovilizado material (afinar subcuenta: 213, 217, 218…)
  ivaSoportado: "472000", // HP IVA soportado (deducible)
  ivaRepercutido: "477000", // HP IVA repercutido (autorrepercusión ISP/intracom)
  retencionesPracticadas: "475100", // HP acreedora por retenciones practicadas (IRPF)
  suplidos: "555000", // Partidas pendientes de aplicación (suplidos)
} as const;

// Umbral del IVA para considerar un bien como "de inversión" (art. 108 LIVA).
export const UMBRAL_BIEN_INVERSION = 3005.06;

// Excepciones: aunque superen el umbral, NO son bienes de inversión.
export const EXCEPCIONES_BIEN_INVERSION = [
  "Accesorios, piezas de recambio y ejecuciones de obra para reparar bienes de inversión",
  "Envases y embalajes, aunque sean reutilizables",
  "Ropa de trabajo del sujeto pasivo o su personal",
  "Cualquier bien con valor de adquisición inferior a 3.005,06 €",
];

const LETRA_ENTIDAD: Record<string, string> = {
  A: "S.A.",
  B: "S.L.",
  C: "S. Colectiva",
  D: "S. Comanditaria",
  E: "Comunidad de bienes",
  F: "Cooperativa",
  G: "Asociación / fundación",
  H: "Comunidad de propietarios",
  J: "Sociedad civil",
  N: "Entidad extranjera",
  P: "Corporación local",
  Q: "Organismo público",
  R: "Congregación o institución religiosa",
  S: "Órgano de la Administración",
  U: "UTE",
  V: "Otro tipo",
  W: "Establecimiento de no residente",
};

export interface TipoEntidad {
  sociedad: boolean; // true => obligada a contabilidad (asiento PGC)
  etiqueta: string;
}

// Determina si el titular del NIF es persona jurídica (CIF) o física (NIF/NIE).
export function tipoEntidad(nif: string): TipoEntidad {
  const v = validarIdentificador(nif);
  if (v.tipo === "CIF") {
    const letra = limpiarId(nif)[0];
    return { sociedad: true, etiqueta: LETRA_ENTIDAD[letra] ?? "Persona jurídica" };
  }
  if (v.tipo === "NIF" || v.tipo === "NIE") {
    return { sociedad: false, etiqueta: "Persona física (autónomo)" };
  }
  return { sociedad: false, etiqueta: "Sin determinar" };
}

export function superaUmbralInversion(base: number): boolean {
  return base >= UMBRAL_BIEN_INVERSION;
}

// --- Asiento contable (partida doble) ---
export interface ApunteContable {
  cuenta: string;
  concepto: string;
  debe: number;
  haber: number;
}

export interface Asiento {
  fecha: string;
  descripcion: string;
  apuntes: ApunteContable[];
  cuadra: boolean;
  totalDebe: number;
  totalHaber: number;
}

// Construye el asiento de una factura RECIBIDA para una sociedad.
export function construirAsiento(inv: Invoice, empresa: EmpresaData | null): Asiento {
  const apuntes: ApunteContable[] = [];
  const concepto = `Fra. ${inv.serie ? inv.serie + "-" : ""}${inv.numero} ${inv.emisor.nombre}`.trim();

  const enRecargo = empresa?.regimenIva === "recargo_equivalencia";
  const autorrepercute = inv.flags.inversionSujetoPasivo || inv.flags.intracomunitaria;

  // 1) Gasto o inmovilizado (base imponible). Usa la subcuenta confirmada
  //    (sugerida por la IA) o, si es bien de inversión, una cuenta de grupo 2.
  const cuentaGasto = inv.esBienInversion
    ? inv.cuentaGasto && inv.cuentaGasto.startsWith("2")
      ? inv.cuentaGasto
      : PGC.inmovilizado
    : inv.cuentaGasto || PGC.compras;
  let importeGasto = inv.sumaBases;
  // En recargo de equivalencia el IVA (y el recargo) NO son deducibles: se
  // incorporan al coste del bien/gasto.
  if (enRecargo) importeGasto = round2(importeGasto + inv.sumaCuotasIva + inv.sumaRecargo);
  apuntes.push({
    cuenta: cuentaGasto,
    concepto: inv.esBienInversion ? "Bien de inversión" : "Compra / gasto",
    debe: round2(importeGasto),
    haber: 0,
  });

  // 2) IVA soportado (deducible) — salvo recargo de equivalencia.
  if (!enRecargo) {
    if (autorrepercute) {
      // Autorrepercusión (ISP / intracomunitaria): se devenga y se soporta a la vez.
      const auto = round2(
        inv.desglose.reduce((s, d) => s + (d.baseImponible * d.tipoIva) / 100, 0)
      );
      if (auto > 0) {
        apuntes.push({ cuenta: PGC.ivaSoportado, concepto: "IVA soportado (autorrepercusión)", debe: auto, haber: 0 });
        apuntes.push({ cuenta: PGC.ivaRepercutido, concepto: "IVA repercutido (autorrepercusión)", debe: 0, haber: auto });
      }
    } else if (inv.sumaCuotasIva > 0) {
      apuntes.push({ cuenta: PGC.ivaSoportado, concepto: "IVA soportado", debe: round2(inv.sumaCuotasIva), haber: 0 });
    }
  }

  // 3) Suplidos (sin IVA ni IRPF, fuera de base).
  if (inv.totalSuplidos > 0) {
    apuntes.push({ cuenta: PGC.suplidos, concepto: "Suplidos", debe: round2(inv.totalSuplidos), haber: 0 });
  }

  // 4) Retención de IRPF practicada (la debemos a Hacienda).
  if (inv.totalRetencion > 0) {
    apuntes.push({
      cuenta: PGC.retencionesPracticadas,
      concepto: `Retención IRPF ${inv.retencion?.tipo ?? ""}%`,
      debe: 0,
      haber: round2(inv.totalRetencion),
    });
  }

  // 5) Proveedor / acreedor (lo que pagamos). Subcuenta específica del tercero
  //    (cada CIF su cuenta) si está asignada; si no, la cuenta colectiva.
  apuntes.push({
    cuenta:
      inv.cuentaProveedor || (inv.esBienInversion ? PGC.acreedores : PGC.proveedores),
    concepto: inv.emisor.nombre || "Proveedor",
    debe: 0,
    haber: round2(inv.totalFactura),
  });

  const totalDebe = round2(apuntes.reduce((s, a) => s + a.debe, 0));
  const totalHaber = round2(apuntes.reduce((s, a) => s + a.haber, 0));

  return {
    fecha: inv.fechaExpedicion,
    descripcion: concepto,
    apuntes,
    totalDebe,
    totalHaber,
    cuadra: Math.abs(totalDebe - totalHaber) <= 0.01,
  };
}

// --- Libro registro (autónomos) ---
export interface RegistroLibro {
  fecha: string;
  numero: string;
  proveedor: string;
  nif: string;
  base: number;
  tipoIva: number;
  cuotaIva: number;
  tipoIrpf: number;
  retencion: number;
  total: number;
  ivaDeducible: boolean;
  bienInversion: boolean;
}

export function construirLibroRegistro(inv: Invoice): RegistroLibro {
  const ivaDeducible =
    !inv.flags.operacionExenta && !inv.flags.inversionSujetoPasivo && inv.sumaCuotasIva > 0;
  return {
    fecha: inv.fechaExpedicion,
    numero: `${inv.serie ? inv.serie + "-" : ""}${inv.numero}`,
    proveedor: inv.emisor.nombre,
    nif: inv.emisor.nif,
    base: round2(inv.sumaBases),
    tipoIva: inv.desglose[0]?.tipoIva ?? 0,
    cuotaIva: round2(inv.sumaCuotasIva),
    tipoIrpf: inv.retencion?.tipo ?? 0,
    retencion: round2(inv.totalRetencion),
    total: round2(inv.totalFactura),
    ivaDeducible,
    bienInversion: !!inv.esBienInversion,
  };
}
