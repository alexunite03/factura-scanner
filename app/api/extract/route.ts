import { NextResponse } from "next/server";
import { EXTRACTION_PROMPT } from "@/lib/ai-prompt";
import { normalizeExtraction } from "@/lib/normalize";

// La API key SOLO vive en el servidor (.env.local). Nunca se expone al cliente.
export const runtime = "nodejs";
export const maxDuration = 60;

type Provider = "groq" | "openrouter";

const ENDPOINTS: Record<Provider, string> = {
  groq: "https://api.groq.com/openai/v1/chat/completions",
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
};

// Extrae el primer objeto JSON de una respuesta que puede traer ```json o texto.
function extractJson(content: string): unknown {
  let s = content.trim();
  // Quita vallas de markdown ```json ... ```
  s = s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  // Recorta al primer { ... último }
  const first = s.indexOf("{");
  const last = s.lastIndexOf("}");
  if (first !== -1 && last !== -1 && last > first) {
    s = s.slice(first, last + 1);
  }
  return JSON.parse(s);
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      imageDataUrl?: string;
      imageDataUrls?: string[];
    };
    // Acepta una imagen (imageDataUrl) o varias (imageDataUrls, p.ej. PDF
    // multipágina). Todas deben ser data URLs base64 de imagen. Tope de 8
    // imágenes (el mismo que aplica lib/pdf.ts al renderizar un PDF).
    const images = (
      body.imageDataUrls?.length ? body.imageDataUrls : [body.imageDataUrl]
    )
      .filter((u): u is string => !!u && u.startsWith("data:image/"))
      .slice(0, 8);

    if (images.length === 0) {
      return NextResponse.json(
        { error: "Falta la imagen (se espera un data URL base64)." },
        { status: 400 }
      );
    }

    const provider = (process.env.AI_PROVIDER || "groq").toLowerCase() as Provider;
    const model = process.env.AI_MODEL;
    const apiKey =
      provider === "openrouter"
        ? process.env.OPENROUTER_API_KEY
        : process.env.GROQ_API_KEY;

    if (!model) {
      return NextResponse.json(
        { error: "Falta AI_MODEL en .env.local." },
        { status: 500 }
      );
    }
    if (!apiKey) {
      return NextResponse.json(
        {
          error: `Falta la API key de ${provider} en .env.local (${
            provider === "openrouter" ? "OPENROUTER_API_KEY" : "GROQ_API_KEY"
          }).`,
        },
        { status: 500 }
      );
    }

    const endpoint = ENDPOINTS[provider] ?? ENDPOINTS.groq;

    const payload = {
      model,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: EXTRACTION_PROMPT },
            ...images.map((url) => ({
              type: "image_url" as const,
              image_url: { url },
            })),
          ],
        },
      ],
      temperature: 0,
      // Holgura para facturas con muchas líneas: un JSON truncado no parsea.
      max_tokens: 4000,
    };

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    };
    // OpenRouter recomienda estas cabeceras de atribución.
    if (provider === "openrouter") {
      headers["HTTP-Referer"] = "http://localhost:3000";
      headers["X-Title"] = "Factura Scanner";
    }

    const aiRes = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

    if (!aiRes.ok) {
      const detail = await aiRes.text().catch(() => "");
      return NextResponse.json(
        {
          error: `El proveedor de IA respondió ${aiRes.status}.`,
          detalle: detail.slice(0, 500),
        },
        { status: 502 }
      );
    }

    const data = (await aiRes.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      return NextResponse.json(
        { error: "La IA no devolvió contenido." },
        { status: 502 }
      );
    }

    let parsed: unknown;
    try {
      parsed = extractJson(content);
    } catch {
      return NextResponse.json(
        {
          error: "La IA no devolvió un JSON válido.",
          detalle: content.slice(0, 500),
        },
        { status: 502 }
      );
    }

    // Normaliza y RECALCULA los totales en el servidor.
    const invoice = normalizeExtraction(parsed);
    return NextResponse.json({ invoice });
  } catch (err) {
    return NextResponse.json(
      { error: "Error procesando la factura.", detalle: String(err) },
      { status: 500 }
    );
  }
}
