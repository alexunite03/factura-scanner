import { NextResponse } from "next/server";
import { getEmpresa, saveEmpresa } from "@/lib/db";
import type { EmpresaData } from "@/lib/types";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const email = new URL(req.url).searchParams.get("email");
  if (!email) return NextResponse.json({ error: "Falta email." }, { status: 400 });
  return NextResponse.json({ empresa: await getEmpresa(email) });
}

export async function PUT(req: Request) {
  let email: string | undefined;
  let empresa: EmpresaData | undefined;
  try {
    ({ email, empresa } = (await req.json()) as { email?: string; empresa?: EmpresaData });
  } catch {
    return NextResponse.json({ error: "Cuerpo JSON inválido." }, { status: 400 });
  }
  if (!email || !empresa?.nombre || !empresa?.nif) {
    return NextResponse.json({ error: "Falta email o empresa." }, { status: 400 });
  }
  try {
    await saveEmpresa(email, empresa);
  } catch {
    return NextResponse.json({ error: "No se pudo guardar la empresa." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
