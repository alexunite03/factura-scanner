import { NextResponse } from "next/server";
import { getStats } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const email = new URL(req.url).searchParams.get("email");
  if (!email) return NextResponse.json({ error: "Falta email." }, { status: 400 });
  return NextResponse.json({ stats: await getStats(email) });
}
