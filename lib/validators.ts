// Validación DETERMINISTA en código (no en la IA).
//
// La IA solo EXTRAE los identificadores y los importes; la validación con
// dígito de control y el cuadre aritmético se hacen aquí, donde son
// deterministas y auditables.

import type { CuadreResult, IdValidation, Invoice, ExtractedInvoice } from "./types";

const DNI_LETTERS = "TRWAGMYFPDXBNJZSQVHLCKE";
// Mapa del dígito de control de CIF a letra: A=1 … J=0  ->  índice 0 = J.
const CIF_CONTROL_LETTERS = "JABCDEFGHI";

// Normaliza un identificador: mayúsculas y solo [0-9A-Z].
export function limpiarId(raw: string): string {
  return (raw || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
}

// --- NIF / DNI: 8 dígitos + letra de control (módulo 23) ---
export function validarNif(value: string): boolean {
  const id = limpiarId(value);
  if (!/^\d{8}[A-Z]$/.test(id)) return false;
  const numero = parseInt(id.slice(0, 8), 10);
  return DNI_LETTERS[numero % 23] === id[8];
}

// --- NIE: letra inicial X/Y/Z -> 0/1/2, luego mismo módulo 23 ---
export function validarNie(value: string): boolean {
  const id = limpiarId(value);
  if (!/^[XYZ]\d{7}[A-Z]$/.test(id)) return false;
  const prefijo = { X: "0", Y: "1", Z: "2" }[id[0] as "X" | "Y" | "Z"];
  const numero = parseInt(prefijo + id.slice(1, 8), 10);
  return DNI_LETTERS[numero % 23] === id[8];
}

// --- CIF: letra de entidad + 7 dígitos + carácter de control ---
export function validarCif(value: string): boolean {
  const id = limpiarId(value);
  if (!/^[ABCDEFGHJKLMNPQRSUVW]\d{7}[0-9A-J]$/.test(id)) return false;

  const letra = id[0];
  const digitos = id.slice(1, 8);
  const control = id[8];

  let suma = 0;
  for (let i = 0; i < digitos.length; i++) {
    const n = parseInt(digitos[i], 10);
    // Posiciones impares (1.ª, 3.ª… = índices pares) -> ×2 y suma de dígitos.
    if (i % 2 === 0) {
      const doble = n * 2;
      suma += Math.floor(doble / 10) + (doble % 10);
    } else {
      // Posiciones pares -> se suman tal cual.
      suma += n;
    }
  }

  const unidad = suma % 10;
  const digitoControl = (10 - unidad) % 10;
  const letraControl = CIF_CONTROL_LETTERS[digitoControl];

  if ("PQRSNW".includes(letra)) {
    // Control siempre alfabético.
    return control === letraControl;
  }
  if ("ABCDEFGHJUV".includes(letra)) {
    // Control siempre numérico.
    return control === String(digitoControl);
  }
  // K, L, M y resto: admiten control numérico o alfabético.
  return control === String(digitoControl) || control === letraControl;
}

// Valida un identificador detectando automáticamente su tipo.
export function validarIdentificador(value: string): IdValidation {
  const id = limpiarId(value);
  if (!id) {
    return { tipo: "desconocido", valido: false, mensaje: "Vacío" };
  }
  if (/^[XYZ]\d{7}[A-Z]$/.test(id)) {
    const ok = validarNie(id);
    return {
      tipo: "NIE",
      valido: ok,
      mensaje: ok ? "NIE válido" : "Letra de control de NIE incorrecta",
    };
  }
  if (/^\d{8}[A-Z]$/.test(id)) {
    const ok = validarNif(id);
    return {
      tipo: "NIF",
      valido: ok,
      mensaje: ok ? "NIF válido" : "Letra de control de NIF incorrecta",
    };
  }
  if (/^[ABCDEFGHJKLMNPQRSUVW]\d{7}[0-9A-J]$/.test(id)) {
    const ok = validarCif(id);
    return {
      tipo: "CIF",
      valido: ok,
      mensaje: ok ? "CIF válido" : "Dígito de control de CIF incorrecto",
    };
  }
  return { tipo: "desconocido", valido: false, mensaje: "Formato no reconocido" };
}

// Redondeo a 2 decimales evitando errores de coma flotante.
export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

// Recalcula los totales a partir del desglose, la retención y los suplidos.
// Es la fuente de verdad de los importes: el back-end recalcula, no confía en
// los totales extraídos por la IA.
export function recalcularTotales(inv: Pick<
  ExtractedInvoice | Invoice,
  "desglose" | "retencion" | "suplidos"
>) {
  const sumaBases = round2(
    (inv.desglose ?? []).reduce((s, d) => s + (d.baseImponible || 0), 0)
  );
  const sumaCuotasIva = round2(
    (inv.desglose ?? []).reduce((s, d) => s + (d.cuotaIva || 0), 0)
  );
  const sumaRecargo = round2(
    (inv.desglose ?? []).reduce((s, d) => s + (d.cuotaRecargo || 0), 0)
  );
  // La retención siempre se RESTA: se trata como magnitud positiva aunque la
  // factura (o la IA) la exprese con signo negativo.
  const totalRetencion = round2(Math.abs(inv.retencion?.importe || 0));
  const totalSuplidos = round2(
    (inv.suplidos ?? []).reduce((s, x) => s + (x.importe || 0), 0)
  );
  const totalFactura = round2(
    sumaBases + sumaCuotasIva + sumaRecargo - totalRetencion + totalSuplidos
  );
  return {
    sumaBases,
    sumaCuotasIva,
    sumaRecargo,
    totalRetencion,
    totalSuplidos,
    totalFactura,
  };
}

// Comprueba el cuadre aritmético con tolerancia (por defecto ±0,01 €):
// Total = Σ base + Σ cuota IVA + Σ recargo − retención IRPF + suplidos
export function comprobarCuadre(
  inv: Pick<
    ExtractedInvoice | Invoice,
    "desglose" | "retencion" | "suplidos" | "totalFactura"
  >,
  tolerancia = 0.01
): CuadreResult {
  const { totalFactura: totalCalculado } = recalcularTotales(inv);
  const totalDeclarado = round2(inv.totalFactura || 0);
  const diferencia = round2(totalDeclarado - totalCalculado);
  return {
    cuadra: Math.abs(diferencia) <= tolerancia,
    totalCalculado,
    totalDeclarado,
    diferencia,
  };
}
