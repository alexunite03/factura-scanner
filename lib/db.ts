// Base de datos REAL con libSQL (SQLite). Persiste empresas y facturas por
// usuario. Compatible con serverless (Netlify): en producción habla con una
// base de datos Turso (libSQL) por red; en local, si no hay credenciales, cae
// a un archivo SQLite (`file:data/facturas.db`) — así el desarrollo sigue
// funcionando sin Turso.
//
// Diseño: la tabla `invoices` guarda columnas consultables (para el dashboard)
// + el JSON íntegro de la factura; y `tax_breakdown` es la TABLA HIJA que
// normaliza el desglose por tipo de IVA (1 factura → N filas), que es la
// decisión de diseño central del proyecto.

import { createClient, type Client, type InStatement, type InValue } from "@libsql/client";
import type { EmpresaData, Invoice, Stats } from "./types";
import { comprobarCuadre } from "./validators";
import { modoVerifactu } from "./spanish-tax";

// Singleton del cliente + inicialización del esquema (sobreviven al hot-reload
// de dev y se reutilizan entre invocaciones serverless «calientes»).
const g = globalThis as unknown as { __dbClient?: Client; __dbInit?: Promise<void> };

function getClient(): Client {
  if (g.__dbClient) return g.__dbClient;
  const url = process.env.TURSO_DATABASE_URL || "file:data/facturas.db";
  const authToken = process.env.TURSO_AUTH_TOKEN;
  g.__dbClient = createClient(authToken ? { url, authToken } : { url });
  return g.__dbClient;
}

// Sentencias de creación del esquema (idempotentes). Se ejecutan una vez por
// proceso. Las columnas del archivado van ya en la tabla (BD nueva en Turso).
const SCHEMA: string[] = [
  `CREATE TABLE IF NOT EXISTS empresas (
     email        TEXT PRIMARY KEY,
     nombre       TEXT NOT NULL,
     nif          TEXT NOT NULL,
     domicilio    TEXT,
     cp           TEXT,
     municipio    TEXT,
     provincia    TEXT,
     pais         TEXT,
     regimen_iva  TEXT NOT NULL DEFAULT 'general',
     updated_at   TEXT NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS invoices (
     id              TEXT PRIMARY KEY,
     user_email      TEXT NOT NULL,
     created_at      TEXT NOT NULL,
     numero          TEXT,
     serie           TEXT,
     tipo_documento  TEXT,
     tax_kind        TEXT,
     fecha_expedicion TEXT,
     fecha_operacion TEXT,
     moneda          TEXT,
     emisor_nombre   TEXT,
     emisor_nif      TEXT,
     receptor_nombre TEXT,
     receptor_nif    TEXT,
     suma_bases      REAL,
     suma_cuotas_iva REAL,
     suma_recargo    REAL,
     total_retencion REAL,
     total_suplidos  REAL,
     total_factura   REAL,
     inversion_sp    INTEGER DEFAULT 0,
     exenta          INTEGER DEFAULT 0,
     intracom        INTEGER DEFAULT 0,
     recargo_eq      INTEGER DEFAULT 0,
     verifactu       INTEGER DEFAULT 0,
     cuadra          INTEGER DEFAULT 0,
     archivo_hash    TEXT,
     archivo_mime    TEXT,
     json            TEXT NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS idx_invoices_user ON invoices(user_email)`,
  `CREATE TABLE IF NOT EXISTS tax_breakdown (
     invoice_id     TEXT NOT NULL,
     base_imponible REAL,
     tipo_iva       REAL,
     cuota_iva      REAL,
     tipo_recargo   REAL,
     cuota_recargo  REAL
   )`,
  `CREATE INDEX IF NOT EXISTS idx_tb_invoice ON tax_breakdown(invoice_id)`,
  // Registro de terceros: una subcuenta correlativa por NIF y usuario.
  `CREATE TABLE IF NOT EXISTS terceros (
     user_email TEXT NOT NULL,
     nif        TEXT NOT NULL,
     numero     INTEGER NOT NULL,
     nombre     TEXT,
     PRIMARY KEY (user_email, nif)
   )`,
];

function ready(): Promise<void> {
  if (!g.__dbInit) {
    g.__dbInit = getClient()
      .batch(SCHEMA, "write")
      .then(() => undefined)
      .catch((err) => {
        // Si la init falla, no la cacheamos: el próximo intento la reintenta.
        g.__dbInit = undefined;
        throw err;
      });
  }
  return g.__dbInit;
}

// Ejecuta una sentencia tras asegurar el esquema.
async function exec(sql: string, args: InValue[] = []) {
  await ready();
  return getClient().execute({ sql, args });
}

const b = (v: boolean | undefined | null): number => (v ? 1 : 0);
const numOf = (v: unknown): number => (typeof v === "bigint" ? Number(v) : Number(v ?? 0));
const strOf = (v: unknown): string => (v == null ? "" : String(v));

// ---------------------------------------------------------------------------
// Empresa
// ---------------------------------------------------------------------------

export async function getEmpresa(email: string): Promise<EmpresaData | null> {
  const { rows } = await exec(`SELECT * FROM empresas WHERE email = ?`, [email]);
  const row = rows[0];
  if (!row) return null;
  return {
    nombre: strOf(row.nombre),
    nif: strOf(row.nif),
    domicilio: (row.domicilio as string) ?? "",
    cp: (row.cp as string) ?? "",
    municipio: (row.municipio as string) ?? "",
    provincia: (row.provincia as string) ?? "",
    pais: (row.pais as string) ?? "España",
    regimenIva: (row.regimen_iva as EmpresaData["regimenIva"]) ?? "general",
  };
}

export async function saveEmpresa(email: string, e: EmpresaData): Promise<void> {
  await exec(
    `INSERT INTO empresas (email, nombre, nif, domicilio, cp, municipio, provincia, pais, regimen_iva, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(email) DO UPDATE SET
       nombre=excluded.nombre, nif=excluded.nif, domicilio=excluded.domicilio,
       cp=excluded.cp, municipio=excluded.municipio, provincia=excluded.provincia,
       pais=excluded.pais, regimen_iva=excluded.regimen_iva, updated_at=excluded.updated_at`,
    [
      email,
      e.nombre,
      e.nif,
      e.domicilio ?? null,
      e.cp ?? null,
      e.municipio ?? null,
      e.provincia ?? null,
      e.pais ?? "España",
      e.regimenIva,
      new Date().toISOString(),
    ]
  );
}

// ---------------------------------------------------------------------------
// Facturas
// ---------------------------------------------------------------------------

export async function listFacturas(email: string): Promise<Invoice[]> {
  const { rows } = await exec(
    `SELECT json FROM invoices WHERE user_email = ? ORDER BY created_at DESC`,
    [email]
  );
  return rows.map((r) => JSON.parse(strOf(r.json)) as Invoice);
}

// Asigna (o reutiliza) un número de tercero correlativo por NIF y usuario.
export async function ensureTercero(email: string, nif: string, nombre?: string): Promise<number> {
  const existing = await exec(
    `SELECT numero FROM terceros WHERE user_email = ? AND nif = ?`,
    [email, nif]
  );
  if (existing.rows[0]) return numOf(existing.rows[0].numero);
  const max = await exec(
    `SELECT COALESCE(MAX(numero), 0) m FROM terceros WHERE user_email = ?`,
    [email]
  );
  const numero = numOf(max.rows[0]?.m) + 1;
  await exec(`INSERT INTO terceros (user_email, nif, numero, nombre) VALUES (?,?,?,?)`, [
    email,
    nif,
    numero,
    nombre ?? null,
  ]);
  return numero;
}

// Subcuenta del proveedor: 400 + correlativo de 5 dígitos (p.ej. 40000007).
export function cuentaProveedor(numero: number): string {
  return "400" + String(numero).padStart(5, "0");
}

export async function insertFactura(email: string, invoice: Invoice): Promise<void> {
  // Estampa la subcuenta específica del proveedor según su NIF (cada CIF → su cuenta).
  const inv: Invoice =
    invoice.emisor.nif && !invoice.cuentaProveedor
      ? {
          ...invoice,
          cuentaProveedor: cuentaProveedor(
            await ensureTercero(email, invoice.emisor.nif, invoice.emisor.nombre)
          ),
        }
      : invoice;
  const cuadra = comprobarCuadre(inv).cuadra;

  // Inserción atómica: cabecera + reemplazo del desglose, en un solo batch.
  const stmts: InStatement[] = [
    {
      sql: `INSERT OR REPLACE INTO invoices (
        id, user_email, created_at, numero, serie, tipo_documento, tax_kind,
        fecha_expedicion, fecha_operacion, moneda,
        emisor_nombre, emisor_nif, receptor_nombre, receptor_nif,
        suma_bases, suma_cuotas_iva, suma_recargo, total_retencion, total_suplidos, total_factura,
        inversion_sp, exenta, intracom, recargo_eq, verifactu, cuadra,
        archivo_hash, archivo_mime, json
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      args: [
        inv.id,
        email,
        inv.creadaEn,
        inv.numero,
        inv.serie ?? null,
        inv.tipoDocumento,
        inv.taxKind,
        inv.fechaExpedicion,
        inv.fechaOperacion ?? null,
        inv.moneda,
        inv.emisor.nombre,
        inv.emisor.nif,
        inv.receptor.nombre,
        inv.receptor.nif,
        inv.sumaBases,
        inv.sumaCuotasIva,
        inv.sumaRecargo,
        inv.totalRetencion,
        inv.totalSuplidos,
        inv.totalFactura,
        b(inv.flags.inversionSujetoPasivo),
        b(inv.flags.operacionExenta),
        b(inv.flags.intracomunitaria),
        b(inv.flags.recargoEquivalencia),
        // Solo cuenta como VERI*FACTU si el QR lleva la leyenda (modo remitido a
        // la AEAT); un QR sin leyenda es un SIF en modo NO VERI*FACTU.
        b(modoVerifactu(inv.verifactu) === "verifactu"),
        b(cuadra),
        inv.archivoHash ?? null,
        inv.archivoMime ?? null,
        JSON.stringify(inv),
      ],
    },
    { sql: `DELETE FROM tax_breakdown WHERE invoice_id = ?`, args: [inv.id] },
    ...inv.desglose.map((d) => ({
      sql: `INSERT INTO tax_breakdown (invoice_id, base_imponible, tipo_iva, cuota_iva, tipo_recargo, cuota_recargo)
            VALUES (?,?,?,?,?,?)`,
      args: [
        inv.id,
        d.baseImponible,
        d.tipoIva,
        d.cuotaIva,
        d.tipoRecargo ?? null,
        d.cuotaRecargo ?? null,
      ] as InValue[],
    })),
  ];

  await ready();
  await getClient().batch(stmts, "write");
}

export async function deleteFactura(email: string, id: string): Promise<void> {
  await ready();
  // Sin depender de ON DELETE CASCADE (no garantizado en remoto): borro a mano.
  await getClient().batch(
    [
      { sql: `DELETE FROM invoices WHERE id = ? AND user_email = ?`, args: [id, email] },
      { sql: `DELETE FROM tax_breakdown WHERE invoice_id = ?`, args: [id] },
    ],
    "write"
  );
}

// Factura por id con su dueño (para servir el archivo y para el gestor).
export async function getFacturaById(
  id: string
): Promise<{ email: string; invoice: Invoice } | null> {
  const { rows } = await exec(`SELECT user_email, json FROM invoices WHERE id = ?`, [id]);
  const row = rows[0];
  return row
    ? { email: strOf(row.user_email), invoice: JSON.parse(strOf(row.json)) as Invoice }
    : null;
}

// ---------------------------------------------------------------------------
// Gestor (admin)
// ---------------------------------------------------------------------------

// Todas las facturas de todos los clientes (vista del gestor).
export async function listAllFacturas(): Promise<{ email: string; invoice: Invoice }[]> {
  const { rows } = await exec(
    `SELECT user_email, json FROM invoices ORDER BY created_at DESC`
  );
  return rows.map((r) => ({
    email: strOf(r.user_email),
    invoice: JSON.parse(strOf(r.json)) as Invoice,
  }));
}

// Marca (o desmarca) una factura como verificada por el gestor.
export async function setVerificada(
  id: string,
  adminEmail: string,
  verificada: boolean
): Promise<Invoice | null> {
  const found = await getFacturaById(id);
  if (!found) return null;
  const inv: Invoice = {
    ...found.invoice,
    estado: verificada ? "verificada" : "confirmada",
    verificadaPor: verificada ? adminEmail : null,
    verificadaEn: verificada ? new Date().toISOString() : null,
  };
  await exec(`UPDATE invoices SET json = ? WHERE id = ?`, [JSON.stringify(inv), id]);
  return inv;
}

// ---------------------------------------------------------------------------
// Estadísticas (dashboard)
// ---------------------------------------------------------------------------

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export async function getStats(email: string): Promise<Stats> {
  const totRes = await exec(
    `SELECT
       COUNT(*) n,
       COALESCE(SUM(total_factura),0) facturado,
       COALESCE(SUM(suma_bases),0) bases,
       COALESCE(SUM(suma_cuotas_iva),0) iva,
       COALESCE(SUM(suma_recargo),0) recargo,
       COALESCE(SUM(total_retencion),0) retenciones,
       COALESCE(SUM(total_suplidos),0) suplidos,
       COALESCE(SUM(cuadra),0) cuadran,
       COALESCE(SUM(inversion_sp),0) isp,
       COALESCE(SUM(exenta),0) exenta,
       COALESCE(SUM(intracom),0) intracom,
       COALESCE(SUM(recargo_eq),0) recargo_eq,
       COALESCE(SUM(verifactu),0) verifactu
     FROM invoices WHERE user_email = ?`,
    [email]
  );
  const tot = totRes.rows[0] ?? {};

  const porTipoIva = (
    await exec(
      `SELECT tb.tipo_iva tipo, SUM(tb.base_imponible) base, SUM(tb.cuota_iva) cuota, COUNT(*) c
       FROM tax_breakdown tb JOIN invoices i ON tb.invoice_id = i.id
       WHERE i.user_email = ? GROUP BY tb.tipo_iva ORDER BY tb.tipo_iva DESC`,
      [email]
    )
  ).rows.map((x) => ({
    tipo: numOf(x.tipo),
    base: r2(numOf(x.base)),
    cuota: r2(numOf(x.cuota)),
    count: numOf(x.c),
  }));

  const porMes = (
    await exec(
      `SELECT substr(fecha_expedicion,1,7) mes, SUM(total_factura) total, COUNT(*) c
       FROM invoices WHERE user_email = ? AND fecha_expedicion IS NOT NULL AND fecha_expedicion != ''
       GROUP BY mes ORDER BY mes`,
      [email]
    )
  ).rows.map((x) => ({ mes: strOf(x.mes), total: r2(numOf(x.total)), count: numOf(x.c) }));

  const porTaxKind = (
    await exec(
      `SELECT tax_kind, COUNT(*) c FROM invoices WHERE user_email = ? GROUP BY tax_kind`,
      [email]
    )
  ).rows.map((x) => ({ taxKind: strOf(x.tax_kind), count: numOf(x.c) }));

  const topEmisores = (
    await exec(
      `SELECT emisor_nombre nombre, emisor_nif nif, COUNT(*) c, SUM(total_factura) total
       FROM invoices WHERE user_email = ? GROUP BY emisor_nif, emisor_nombre
       ORDER BY c DESC, total DESC LIMIT 5`,
      [email]
    )
  ).rows.map((x) => ({
    nombre: strOf(x.nombre),
    nif: strOf(x.nif),
    count: numOf(x.c),
    total: r2(numOf(x.total)),
  }));

  const n = numOf(tot.n);
  return {
    totalFacturas: n,
    totalFacturado: r2(numOf(tot.facturado)),
    totalBases: r2(numOf(tot.bases)),
    totalIva: r2(numOf(tot.iva)),
    totalRecargo: r2(numOf(tot.recargo)),
    totalRetenciones: r2(numOf(tot.retenciones)),
    totalSuplidos: r2(numOf(tot.suplidos)),
    cuadranCount: numOf(tot.cuadran),
    cuadrePct: n ? Math.round((numOf(tot.cuadran) / n) * 100) : 0,
    porTipoIva,
    porMes,
    porTaxKind,
    menciones: {
      inversionSp: numOf(tot.isp),
      exenta: numOf(tot.exenta),
      intracom: numOf(tot.intracom),
      recargoEq: numOf(tot.recargo_eq),
      verifactu: numOf(tot.verifactu),
    },
    topEmisores,
  };
}
