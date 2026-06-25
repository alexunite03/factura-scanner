import { NextResponse } from "next/server";
import { insertFactura, listFacturas } from "@/lib/db";
import { guardarArchivo, mimeSoportado, MAX_ARCHIVO_BYTES } from "@/lib/archivo";
import type { Invoice } from "@/lib/types";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const email = new URL(req.url).searchParams.get("email");
  if (!email) return NextResponse.json({ error: "Falta email." }, { status: 400 });
  return NextResponse.json({ facturas: await listFacturas(email) });
}

// Acepta JSON ({ email, invoice }) o multipart/form-data con el documento
// original además (campos: email, invoice (JSON), archivo (File)).
export async function POST(req: Request) {
  let email: string | undefined;
  let invoice: Invoice | undefined;
  let archivo: File | null = null;

  try {
    if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      const form = await req.formData();
      email = String(form.get("email") ?? "") || undefined;
      const raw = form.get("invoice");
      invoice = typeof raw === "string" ? (JSON.parse(raw) as Invoice) : undefined;
      const f = form.get("archivo");
      archivo = f instanceof File ? f : null;
    } else {
      ({ email, invoice } = (await req.json()) as { email?: string; invoice?: Invoice });
    }
  } catch {
    return NextResponse.json({ error: "Cuerpo de la petición inválido." }, { status: 400 });
  }

  if (!email || !invoice?.id) {
    return NextResponse.json({ error: "Falta email o factura." }, { status: 400 });
  }

  try {
    if (archivo) {
      if (!mimeSoportado(archivo.type)) {
        return NextResponse.json(
          { error: `Tipo de archivo no soportado (${archivo.type}).` },
          { status: 400 }
        );
      }
      if (archivo.size > MAX_ARCHIVO_BYTES) {
        return NextResponse.json(
          { error: "El documento supera el tamaño máximo (15 MB)." },
          { status: 400 }
        );
      }
      const buffer = Buffer.from(await archivo.arrayBuffer());
      invoice = {
        ...invoice,
        archivoHash: await guardarArchivo(buffer, archivo.type),
        archivoMime: archivo.type,
        archivoNombre: archivo.name || null,
      };
    }
    await insertFactura(email, invoice);
  } catch {
    return NextResponse.json({ error: "No se pudo guardar la factura." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, invoice });
}
