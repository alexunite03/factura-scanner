// Archivado del documento original de la factura (foto o PDF) en disco,
// SERVER-ONLY. Los archivos se guardan en data/uploads/ (gitignored, junto a
// la BD) con su hash SHA-256 como nombre: deduplica (la misma factura subida
// dos veces ocupa una) y evita colisiones o nombres conflictivos. La factura
// referencia el archivo por hash+mime; se sirve solo a través de la API con
// control de dueño, nunca desde /public.

import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { readFile, writeFile, access } from "node:fs/promises";
import path from "node:path";

const UPLOADS_DIR = path.join(process.cwd(), "data", "uploads");

const EXT_BY_MIME: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
};

export const MAX_ARCHIVO_BYTES = 15 * 1024 * 1024; // 15 MB por documento

function rutaArchivo(hash: string, mime: string): string {
  // El hash ya valida el nombre; la extensión solo ayuda a inspeccionar a mano.
  const ext = EXT_BY_MIME[mime] ?? "bin";
  return path.join(UPLOADS_DIR, `${hash}.${ext}`);
}

export function mimeSoportado(mime: string): boolean {
  return mime in EXT_BY_MIME;
}

// Guarda el archivo (si no existía) y devuelve su hash SHA-256.
export async function guardarArchivo(buffer: Buffer, mime: string): Promise<string> {
  mkdirSync(UPLOADS_DIR, { recursive: true });
  const hash = createHash("sha256").update(buffer).digest("hex");
  const ruta = rutaArchivo(hash, mime);
  try {
    await access(ruta); // ya existe: misma factura subida antes
  } catch {
    await writeFile(ruta, buffer);
  }
  return hash;
}

export async function leerArchivo(hash: string, mime: string): Promise<Buffer | null> {
  // El hash viene de la BD, no del usuario, pero se valida igualmente.
  if (!/^[0-9a-f]{64}$/.test(hash)) return null;
  try {
    return await readFile(rutaArchivo(hash, mime));
  } catch {
    return null;
  }
}
