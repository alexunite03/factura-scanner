// Base de datos REAL con SQLite integrado en Node (`node:sqlite`, sin
// dependencias ni compilación nativa). Persiste empresas y facturas por usuario.
//
// Diseño: la tabla `invoices` guarda columnas consultables (para el dashboard)
// + el JSON íntegro de la factura; y `tax_breakdown` es la TABLA HIJA que
// normaliza el desglose por tipo de IVA (1 factura → N filas), que es la
// decisión de diseño central del proyecto.

import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";
import type { EmpresaData, Invoice, Stats } from "./types";
import { comprobarCuadre } from "./validators";
import { modoVerifactu } from "./spanish-tax";

const DB_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DB_DIR, "facturas.db");

// Singleton (sobrevive al hot-reload de dev mediante globalThis).
const g = globalThis as unknown as { __facturasDb?: DatabaseSync };

function getDb(): DatabaseSync {
  if (g.__facturasDb) return g.__facturasDb;
  mkdirSync(DB_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS empresas (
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
    );

    CREATE TABLE IF NOT EXISTS invoices (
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
      json            TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_invoices_user ON invoices(user_email);

    CREATE TABLE IF NOT EXISTS tax_breakdown (
      invoice_id     TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      base_imponible REAL,
      tipo_iva       REAL,
      cuota_iva      REAL,
      tipo_recargo   REAL,
      cuota_recargo  REAL
    );
    CREATE INDEX IF NOT EXISTS idx_tb_invoice ON tax_breakdown(invoice_id);

    -- Registro de terceros: una subcuenta correlativa por NIF y usuario.
    CREATE TABLE IF NOT EXISTS terceros (
      user_email TEXT NOT NULL,
      nif        TEXT NOT NULL,
      numero     INTEGER NOT NULL,
      nombre     TEXT,
      PRIMARY KEY (user_email, nif)
    );
  `);
  // Migración suave: bases de datos creadas antes del archivado de originales.
  const cols = db.prepare(`PRAGMA table_info(invoices)`).all() as { name: string }[];
  if (!cols.some((c) => c.name === "archivo_hash")) {
    db.exec(`ALTER TABLE invoices ADD COLUMN archivo_hash TEXT;
             ALTER TABLE invoices ADD COLUMN archivo_mime TEXT;`);
  }
  g.__facturasDb = db;
  return db;
}

const b = (v: boolean | undefined | null) => (v ? 1 : 0);

// ---------------------------------------------------------------------------
// Empresa
// ---------------------------------------------------------------------------

export function getEmpresa(email: string): EmpresaData | null {
  const row = getDb()
    .prepare(`SELECT * FROM empresas WHERE email = ?`)
    .get(email) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    nombre: String(row.nombre ?? ""),
    nif: String(row.nif ?? ""),
    domicilio: (row.domicilio as string) ?? "",
    cp: (row.cp as string) ?? "",
    municipio: (row.municipio as string) ?? "",
    provincia: (row.provincia as string) ?? "",
    pais: (row.pais as string) ?? "España",
    regimenIva: (row.regimen_iva as EmpresaData["regimenIva"]) ?? "general",
  };
}

export function saveEmpresa(email: string, e: EmpresaData): void {
  getDb()
    .prepare(
      `INSERT INTO empresas (email, nombre, nif, domicilio, cp, municipio, provincia, pais, regimen_iva, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(email) DO UPDATE SET
         nombre=excluded.nombre, nif=excluded.nif, domicilio=excluded.domicilio,
         cp=excluded.cp, municipio=excluded.municipio, provincia=excluded.provincia,
         pais=excluded.pais, regimen_iva=excluded.regimen_iva, updated_at=excluded.updated_at`
    )
    .run(
      email,
      e.nombre,
      e.nif,
      e.domicilio ?? null,
      e.cp ?? null,
      e.municipio ?? null,
      e.provincia ?? null,
      e.pais ?? "España",
      e.regimenIva,
      new Date().toISOString()
    );
}

// ---------------------------------------------------------------------------
// Facturas
// ---------------------------------------------------------------------------

export function listFacturas(email: string): Invoice[] {
  const rows = getDb()
    .prepare(`SELECT json FROM invoices WHERE user_email = ? ORDER BY created_at DESC`)
    .all(email) as { json: string }[];
  return rows.map((r) => JSON.parse(r.json) as Invoice);
}

// Asigna (o reutiliza) un número de tercero correlativo por NIF y usuario.
export function ensureTercero(email: string, nif: string, nombre?: string): number {
  const db = getDb();
  const existing = db
    .prepare(`SELECT numero FROM terceros WHERE user_email = ? AND nif = ?`)
    .get(email, nif) as { numero: number } | undefined;
  if (existing) return existing.numero;
  const max = db
    .prepare(`SELECT COALESCE(MAX(numero), 0) m FROM terceros WHERE user_email = ?`)
    .get(email) as { m: number };
  const numero = max.m + 1;
  db.prepare(`INSERT INTO terceros (user_email, nif, numero, nombre) VALUES (?,?,?,?)`).run(
    email,
    nif,
    numero,
    nombre ?? null
  );
  return numero;
}

// Subcuenta del proveedor: 400 + correlativo de 5 dígitos (p.ej. 40000007).
export function cuentaProveedor(numero: number): string {
  return "400" + String(numero).padStart(5, "0");
}

export function insertFactura(email: string, invoice: Invoice): void {
  const db = getDb();
  // Estampa la subcuenta específica del proveedor según su NIF (cada CIF → su cuenta).
  const inv: Invoice =
    invoice.emisor.nif && !invoice.cuentaProveedor
      ? {
          ...invoice,
          cuentaProveedor: cuentaProveedor(
            ensureTercero(email, invoice.emisor.nif, invoice.emisor.nombre)
          ),
        }
      : invoice;
  const cuadra = comprobarCuadre(inv).cuadra;
  db.exec("BEGIN");
  try {
    db.prepare(
      `INSERT OR REPLACE INTO invoices (
        id, user_email, created_at, numero, serie, tipo_documento, tax_kind,
        fecha_expedicion, fecha_operacion, moneda,
        emisor_nombre, emisor_nif, receptor_nombre, receptor_nif,
        suma_bases, suma_cuotas_iva, suma_recargo, total_retencion, total_suplidos, total_factura,
        inversion_sp, exenta, intracom, recargo_eq, verifactu, cuadra,
        archivo_hash, archivo_mime, json
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(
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
      JSON.stringify(inv)
    );
    db.prepare(`DELETE FROM tax_breakdown WHERE invoice_id = ?`).run(inv.id);
    const tb = db.prepare(
      `INSERT INTO tax_breakdown (invoice_id, base_imponible, tipo_iva, cuota_iva, tipo_recargo, cuota_recargo)
       VALUES (?,?,?,?,?,?)`
    );
    for (const d of inv.desglose) {
      tb.run(inv.id, d.baseImponible, d.tipoIva, d.cuotaIva, d.tipoRecargo ?? null, d.cuotaRecargo ?? null);
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function deleteFactura(email: string, id: string): void {
  getDb().prepare(`DELETE FROM invoices WHERE id = ? AND user_email = ?`).run(id, email);
}

// Factura por id con su dueño (para servir el archivo y para el gestor).
export function getFacturaById(
  id: string
): { email: string; invoice: Invoice } | null {
  const row = getDb()
    .prepare(`SELECT user_email, json FROM invoices WHERE id = ?`)
    .get(id) as { user_email: string; json: string } | undefined;
  return row ? { email: row.user_email, invoice: JSON.parse(row.json) as Invoice } : null;
}

// ---------------------------------------------------------------------------
// Gestor (admin)
// ---------------------------------------------------------------------------

// Todas las facturas de todos los clientes (vista del gestor).
export function listAllFacturas(): { email: string; invoice: Invoice }[] {
  const rows = getDb()
    .prepare(`SELECT user_email, json FROM invoices ORDER BY created_at DESC`)
    .all() as { user_email: string; json: string }[];
  return rows.map((r) => ({ email: r.user_email, invoice: JSON.parse(r.json) as Invoice }));
}

// Marca (o desmarca) una factura como verificada por el gestor.
export function setVerificada(
  id: string,
  adminEmail: string,
  verificada: boolean
): Invoice | null {
  const found = getFacturaById(id);
  if (!found) return null;
  const inv: Invoice = {
    ...found.invoice,
    estado: verificada ? "verificada" : "confirmada",
    verificadaPor: verificada ? adminEmail : null,
    verificadaEn: verificada ? new Date().toISOString() : null,
  };
  getDb()
    .prepare(`UPDATE invoices SET json = ? WHERE id = ?`)
    .run(JSON.stringify(inv), id);
  return inv;
}

// ---------------------------------------------------------------------------
// Estadísticas (dashboard)
// ---------------------------------------------------------------------------

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function getStats(email: string): Stats {
  const db = getDb();
  const tot = db
    .prepare(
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
       FROM invoices WHERE user_email = ?`
    )
    .get(email) as Record<string, number>;

  const porTipoIva = (
    db
      .prepare(
        `SELECT tb.tipo_iva tipo, SUM(tb.base_imponible) base, SUM(tb.cuota_iva) cuota, COUNT(*) c
         FROM tax_breakdown tb JOIN invoices i ON tb.invoice_id = i.id
         WHERE i.user_email = ? GROUP BY tb.tipo_iva ORDER BY tb.tipo_iva DESC`
      )
      .all(email) as Record<string, number>[]
  ).map((x) => ({ tipo: x.tipo, base: r2(x.base), cuota: r2(x.cuota), count: x.c }));

  const porMes = (
    db
      .prepare(
        `SELECT substr(fecha_expedicion,1,7) mes, SUM(total_factura) total, COUNT(*) c
         FROM invoices WHERE user_email = ? AND fecha_expedicion IS NOT NULL AND fecha_expedicion != ''
         GROUP BY mes ORDER BY mes`
      )
      .all(email) as Record<string, number | string>[]
  ).map((x) => ({ mes: String(x.mes), total: r2(Number(x.total)), count: Number(x.c) }));

  const porTaxKind = (
    db
      .prepare(`SELECT tax_kind, COUNT(*) c FROM invoices WHERE user_email = ? GROUP BY tax_kind`)
      .all(email) as Record<string, string | number>[]
  ).map((x) => ({ taxKind: String(x.tax_kind), count: Number(x.c) }));

  const topEmisores = (
    db
      .prepare(
        `SELECT emisor_nombre nombre, emisor_nif nif, COUNT(*) c, SUM(total_factura) total
         FROM invoices WHERE user_email = ? GROUP BY emisor_nif, emisor_nombre
         ORDER BY c DESC, total DESC LIMIT 5`
      )
      .all(email) as Record<string, string | number>[]
  ).map((x) => ({ nombre: String(x.nombre ?? ""), nif: String(x.nif ?? ""), count: Number(x.c), total: r2(Number(x.total)) }));

  const n = tot.n || 0;
  return {
    totalFacturas: n,
    totalFacturado: r2(tot.facturado),
    totalBases: r2(tot.bases),
    totalIva: r2(tot.iva),
    totalRecargo: r2(tot.recargo),
    totalRetenciones: r2(tot.retenciones),
    totalSuplidos: r2(tot.suplidos),
    cuadranCount: tot.cuadran,
    cuadrePct: n ? Math.round((tot.cuadran / n) * 100) : 0,
    porTipoIva,
    porMes,
    porTaxKind,
    menciones: {
      inversionSp: tot.isp,
      exenta: tot.exenta,
      intracom: tot.intracom,
      recargoEq: tot.recargo_eq,
      verifactu: tot.verifactu,
    },
    topEmisores,
  };
}
