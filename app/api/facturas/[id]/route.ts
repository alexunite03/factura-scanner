import { NextResponse } from "next/server";
import { deleteFactura } from "@/lib/db";

export const runtime = "nodejs";

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const email = new URL(req.url).searchParams.get("email");
  if (!email) return NextResponse.json({ error: "Falta email." }, { status: 400 });
  await deleteFactura(email, id);
  return NextResponse.json({ ok: true });
}
