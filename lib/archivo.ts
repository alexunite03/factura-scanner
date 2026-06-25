// Archivado del documento original de la factura (foto o PDF), SERVER-ONLY.
//
// En producción (Netlify) se guarda en Netlify Blobs — almacenamiento de
// objetos compatible con serverless, porque el sistema de archivos de las
// funciones es efímero/solo-lectura. En local (sin entorno Netlify) cae a
// disco en data/uploads/, para que el desarrollo siga funcionando.
//
// El nombre del objeto es el hash SHA-256 del contenido: deduplica (la misma
// factura subida dos veces ocupa una) y evita colisiones. La factura referencia
// el archivo por hash+mime; se sirve solo a través de la API con control de
// dueño, nunca desde /public.

import { createHash } from "node:crypto";
import { getStore, type Store } from "@netlify/blobs";

const EXT_BY_MIME: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
};

export const MAX_ARCHIVO_BYTES = 15 * 1024 * 1024; // 15 MB por documento

export function mimeSoportado(mime: string): boolean {
  return mime in EXT_BY_MIME;
}

// Devuelve el store de Netlify Blobs si estamos en su entorno, o null para
// caer al disco local. Se cachea el resultado (incluido el null).
let cachedStore: Store | null | undefined;
function blobStore(): Store | null {
  if (cachedStore !== undefined) return cachedStore;
  try {
    cachedStore = getStore({ name: "facturas-archivos", consistency: "strong" });
  } catch {
    cachedStore = null; // no hay contexto de Blobs (dev local)
  }
  return cachedStore;
}

// --- Fallback a disco local (solo dev) ----------------------------------------
async function rutaLocal(hash: string, mime: string): Promise<string> {
  const path = await import("node:path");
  const ext = EXT_BY_MIME[mime] ?? "bin";
  return path.join(process.cwd(), "data", "uploads", `${hash}.${ext}`);
}

// Guarda el archivo (si no existía) y devuelve su hash SHA-256.
export async function guardarArchivo(buffer: Buffer, mime: string): Promise<string> {
  const hash = createHash("sha256").update(buffer).digest("hex");

  const store = blobStore();
  if (store) {
    // set sobrescribe; mismo hash → mismo contenido, así que es idempotente.
    // Netlify Blobs espera ArrayBuffer (no Buffer de Node).
    const ab = buffer.buffer.slice(
      buffer.byteOffset,
      buffer.byteOffset + buffer.byteLength
    ) as ArrayBuffer;
    await store.set(hash, ab, { metadata: { mime } });
    return hash;
  }

  // Dev: disco local.
  const { mkdirSync } = await import("node:fs");
  const { writeFile, access } = await import("node:fs/promises");
  const path = await import("node:path");
  mkdirSync(path.join(process.cwd(), "data", "uploads"), { recursive: true });
  const ruta = await rutaLocal(hash, mime);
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

  const store = blobStore();
  if (store) {
    const data = (await store.get(hash, { type: "arrayBuffer" })) as ArrayBuffer | null;
    return data ? Buffer.from(data) : null;
  }

  // Dev: disco local.
  const { readFile } = await import("node:fs/promises");
  try {
    return await readFile(await rutaLocal(hash, mime));
  } catch {
    return null;
  }
}
