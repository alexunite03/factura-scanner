"use client";

// Renderiza un PDF a imágenes JPEG (data URLs) en el navegador con pdf.js.
// El modelo de visión de Groq solo acepta imágenes, así que un PDF (incluso
// multipágina) se convierte a una o varias imágenes antes de enviarlo.

const MAX_DIM = 1654; // px del lado mayor — buena resolución para OCR sin pasarse
const DEFAULT_MAX_PAGES = 8;

type PdfjsModule = typeof import("pdfjs-dist");
let pdfjsPromise: Promise<PdfjsModule> | null = null;

async function getPdfjs(): Promise<PdfjsModule> {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist").then((pdfjs) => {
      // Worker copiado a /public en el build (ver public/pdf.worker.min.mjs).
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      return pdfjs;
    });
  }
  return pdfjsPromise;
}

export async function pdfToImages(
  file: File,
  opts?: { maxPages?: number; quality?: number },
  // Se invoca con el canvas de cada página renderizada (p.ej. para buscar el
  // QR tributario); si devuelve true, se deja de invocar para el resto.
  onCanvas?: (canvas: HTMLCanvasElement) => boolean
): Promise<string[]> {
  const pdfjs = await getPdfjs();
  const data = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data });
  const doc = await loadingTask.promise;
  const pages = Math.min(doc.numPages, opts?.maxPages ?? DEFAULT_MAX_PAGES);
  const images: string[] = [];
  let canvasDone = false;

  for (let i = 1; i <= pages; i++) {
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(3, Math.max(1, MAX_DIM / Math.max(base.width, base.height)));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;
    // Fondo blanco (los PDF suelen ser transparentes).
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    images.push(canvas.toDataURL("image/jpeg", opts?.quality ?? 0.85));
    if (onCanvas && !canvasDone) canvasDone = onCanvas(canvas);
    page.cleanup();
  }

  await loadingTask.destroy();
  return images;
}
