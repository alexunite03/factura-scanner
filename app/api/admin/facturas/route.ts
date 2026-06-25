import { NextResponse } from "next/server";
import { listAllFacturas, setVerificada } from "@/lib/db";
import { isAdmin } from "@/lib/admin";

export const runtime = "nodejs";

// Todas las facturas de todos los clientes (solo gestor).
export async function GET(req: Request) {
  const email = new URL(req.url).searchParams.get("email");
  if (!isAdmin(email)) {
    return NextResponse.json({ error: "Solo el gestor puede acceder." }, { status: 403 });
  }
  return NextResponse.json({ facturas: await listAllFacturas() });
}

// Marca o desmarca una factura como verificada por el gestor.
export async function PATCH(req: Request) {
  let email: string | undefined;
  let id: string | undefined;
  let verificada: boolean | undefined;
  try {
    ({ email, id, verificada } = (await req.json()) as {
      email?: string;
      id?: string;
      verificada?: boolean;
    });
  } catch {
    return NextResponse.json({ error: "Cuerpo JSON inválido." }, { status: 400 });
  }
  if (!isAdmin(email)) {
    return NextResponse.json({ error: "Solo el gestor puede verificar." }, { status: 403 });
  }
  if (!id || typeof verificada !== "boolean") {
    return NextResponse.json({ error: "Falta id o verificada." }, { status: 400 });
  }
  const invoice = await setVerificada(id, email!, verificada);
  if (!invoice) {
    return NextResponse.json({ error: "Factura no encontrada." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, invoice });
}
