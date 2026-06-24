import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";

export const runtime = "nodejs";

// ¿Es este email un gestor? (para mostrar u ocultar la vista de verificación)
export async function GET(req: Request) {
  const email = new URL(req.url).searchParams.get("email");
  return NextResponse.json({ admin: isAdmin(email) });
}
