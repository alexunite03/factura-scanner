// Modelo de datos de la factura española.
//
// Decisión de diseño clave: el desglose impositivo es un ARRAY (una fila por
// tipo de IVA/IGIC), no campos sueltos. Las facturas multitipo, el recargo de
// equivalencia y la inversión del sujeto pasivo rompen cualquier esquema plano.

// Tipo de impuesto territorial
export type TaxKind = "IVA" | "IGIC" | "IPSI" | "NONE";

// Tipo de documento
export type DocType = "ordinaria" | "simplificada" | "rectificativa";

// Régimen / menciones especiales
export interface InvoiceFlags {
  inversionSujetoPasivo: boolean; // art. 84.Uno.2º LIVA — sin IVA
  inversionSujetoPasivoTexto?: string | null;
  operacionExenta: boolean; // art. 20 LIVA — sin IVA
  exencionArticulo?: string | null; // p.ej. "20.Uno.9º"
  intracomunitaria: boolean; // art. 25 LIVA — sin IVA
  recargoEquivalencia: boolean; // factura emitida A un minorista
  regimenEspecial?: "criterio_caja" | "rebu" | "agencias_viajes" | null;
  rectificativa?: {
    facturaRectificada: string;
    motivo: string;
    tipo: "R1" | "R2" | "R3" | "R4" | "R5";
  } | null;
}

// Datos de una parte (emisor o receptor)
export interface Party {
  nombre: string; // razón social o nombre y apellidos
  nif: string; // NIF / CIF
  nifIva?: string | null; // NIF-IVA intracomunitario (ES + NIF)
  domicilio?: string | null;
  cp?: string | null;
  municipio?: string | null;
  provincia?: string | null;
  pais?: string | null; // default "España"
}

// Una línea / concepto de la factura
export interface InvoiceLine {
  descripcion: string;
  cantidad?: number | null;
  precioUnitario?: number | null; // sin impuestos
  descuento?: number | null; // descuento de línea
  baseLinea?: number | null;
  tipoIva?: number | null; // % aplicado a esta línea
}

// Desglose por tipo impositivo (UNA fila por tipo)
export interface TaxBreakdown {
  baseImponible: number;
  tipoIva: number; // 21 | 10 | 4 | 0 | (IGIC: 7|3|9.5|15|0)
  cuotaIva: number;
  tipoRecargo?: number | null; // 5.2 | 1.4 | 0.5 | 1.75
  cuotaRecargo?: number | null;
}

// Retención de IRPF
export interface Retencion {
  baseRetencion: number;
  tipo: number; // 15 | 7 | 19 | 2 | 1
  importe: number; // se RESTA del total
}

// Suplidos (pagados en nombre del cliente; sin IVA ni IRPF)
export interface Suplido {
  descripcion: string;
  importe: number;
}

// Detección de VERI*FACTU
export interface VerifactuInfo {
  qrPresente: boolean;
  qrUrl?: string | null;
  huella?: string | null;
  leyenda?: string | null; // "VERI*FACTU" o "Factura verificable..."
}

// La factura completa
export interface Invoice {
  // Cabecera
  numero: string;
  serie?: string | null;
  tipoDocumento: DocType;
  fechaExpedicion: string; // ISO YYYY-MM-DD
  fechaOperacion?: string | null;
  moneda: string; // default "EUR"
  taxKind: TaxKind;

  // Partes
  emisor: Party;
  receptor: Party;

  // Contenido
  lineas: InvoiceLine[];
  desglose: TaxBreakdown[]; // array (uno por tipo)
  retencion?: Retencion | null;
  suplidos: Suplido[];

  // Totales
  sumaBases: number;
  sumaCuotasIva: number;
  sumaRecargo: number;
  totalRetencion: number;
  totalSuplidos: number;
  totalFactura: number;

  // Menciones
  flags: InvoiceFlags;
  verifactu?: VerifactuInfo | null;

  // Contabilidad: el usuario marca si la compra es un bien de inversión
  // (art. 108 LIVA). Decisión humana (hay excepciones), no la extrae la IA.
  esBienInversion?: boolean;
  cuentaGastoSugerida?: string | null; // subcuenta PGC sugerida por la IA (6xx/2xx)
  cuentaGastoNombre?: string | null; // nombre legible de la cuenta sugerida
  cuentaGastoJustificacion?: string | null; // por qué la IA propone esa cuenta
  cuentaGasto?: string | null; // cuenta de gasto/inmovilizado confirmada (DEBE)
  cuentaProveedor?: string | null; // subcuenta del proveedor (HABER), asignada al guardar

  // Archivo original (foto o PDF) archivado en el servidor: se referencia por
  // su hash SHA-256 (deduplica y evita nombres conflictivos).
  archivoHash?: string | null;
  archivoMime?: string | null;
  archivoNombre?: string | null;

  // Verificación del contable (gestor). Las VERI*FACTU no la necesitan
  // (ya constan en la AEAT); el resto pasa por la cola del gestor.
  verificadaPor?: string | null;
  verificadaEn?: string | null;

  // Metadatos de la app
  id: string;
  estado: "pendiente" | "confirmada" | "verificada";
  creadaEn: string;
}

// Lo que devuelve la IA: la factura sin los metadatos de la app.
export type ExtractedInvoice = Omit<Invoice, "id" | "estado" | "creadaEn">;

// ---------------------------------------------------------------------------
// Tipos de la aplicación (no fiscales)
// ---------------------------------------------------------------------------

// Régimen de IVA de la empresa del cliente
export type RegimenIva =
  | "general"
  | "recargo_equivalencia"
  | "exento"
  | "simplificado"
  | "agricultura";

// Datos de "mi empresa" (se usan como receptor por defecto)
export interface EmpresaData {
  nombre: string;
  nif: string;
  domicilio?: string;
  cp?: string;
  municipio?: string;
  provincia?: string;
  pais?: string;
  regimenIva: RegimenIva;
}

// Usuario mock para la demo
export interface DemoUser {
  email: string;
}

// Estado de revisión de un campo en la UI "concepto a concepto"
export type FieldStatus = "pendiente" | "aceptado" | "editado";

// Resultado de la validación de un identificador fiscal
export interface IdValidation {
  tipo: "NIF" | "NIE" | "CIF" | "desconocido";
  valido: boolean;
  mensaje: string;
}

// Resultado del cuadre aritmético
export interface CuadreResult {
  cuadra: boolean;
  totalCalculado: number;
  totalDeclarado: number;
  diferencia: number;
}

// Estadísticas agregadas para el dashboard (cliente-safe; el cálculo en SQL
// vive en lib/db.ts, server-only).
export interface Stats {
  totalFacturas: number;
  totalFacturado: number;
  totalBases: number;
  totalIva: number;
  totalRecargo: number;
  totalRetenciones: number;
  totalSuplidos: number;
  cuadranCount: number;
  cuadrePct: number;
  porTipoIva: { tipo: number; base: number; cuota: number; count: number }[];
  porMes: { mes: string; total: number; count: number }[];
  porTaxKind: { taxKind: string; count: number }[];
  menciones: {
    inversionSp: number;
    exenta: number;
    intracom: number;
    recargoEq: number;
    verifactu: number;
  };
  topEmisores: { nombre: string; nif: string; count: number; total: number }[];
}
