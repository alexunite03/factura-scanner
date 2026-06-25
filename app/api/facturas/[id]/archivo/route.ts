import { NextResponse } from "next/server";
import { getFacturaById } from "@/lib/db";
import { leerArchivo } from "@/lib/archivo";
import { isAdmin } from "@/lib/admin";

export const runtime = "nodejs";

// Sirve el documento original de una factura. Solo puede verlo su dueño
// (mismo email) o el gestor (ADMIN_EMAILS). Nunca se expone desde /public.
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const email = new URL(req.url).searchParams.get("email");
  if (!email) return NextResponse.json({ error: "Falta email." }, { status: 400 });

  const found = await getFacturaById(id);
  if (!found) return NextResponse.json({ error: "Factura no encontrada." }, { status: 404 });

  const esDueno = found.email.toLowerCase() === email.toLowerCase();
  if (!esDueno && !isAdmin(email)) {
    return NextResponse.json({ error: "Sin permiso." }, { status: 403 });
  }

  const { archivoHash, archivoMime, archivoNombre } = found.invoice;
  if (!archivoHash || !archivoMime) {
    return NextResponse.json({ error: "La factura no tiene documento archivado." }, { status: 404 });
  }

  const buffer = await leerArchivo(archivoHash, archivoMime);
  if (!buffer) {
    return NextResponse.json({ error: "Documento no disponible." }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": archivoMime,
      "Content-Disposition": `inline; filename="${(archivoNombre ?? "factura").replace(/[^\w.\- ]/g, "_")}"`,
      "Cache-Control": "private, max-age=3600",
    },
  });
}
