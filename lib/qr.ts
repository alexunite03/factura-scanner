"use client";

// QR tributario (RD 1007/2023). Según la especificación técnica de la AEAT
// («Detalle de las especificaciones técnicas del código QR de la factura»,
// v0.5.0), el QR contiene la URL del servicio de cotejo con 4 parámetros
// obligatorios: nif (emisor), numserie (serie+número, ≤60 chars), fecha
// (DD-MM-AAAA) e importe (total con punto decimal). El PATH distingue el modo:
//   /wlpl/TIKE-CONT/ValidarQR            → sistema que emite facturas verificables (VERI*FACTU)
//   /wlpl/TIKE-CONT/ValidarQRNoVerifactu → sistema en modo NO VERI*FACTU
// Esos cuatro datos son AUTORITATIVOS: si el QR se lee, prevalecen sobre lo
// que extraiga la IA de la imagen.

import jsQR from "jsqr";
import type { ExtractedInvoice } from "./types";
import { round2 } from "./validators";

export interface AeatQrData {
  modo: "verifactu" | "no_verifactu";
  nifEmisor: string;
  numSerie: string;
  fecha: string; // ISO YYYY-MM-DD
  importe: number;
  url: string;
}

const AEAT_HOSTS = [
  "www2.agenciatributaria.gob.es", // producción
  "prewww2.aeat.es", // portal de pruebas externas
];

// DD-MM-AAAA → YYYY-MM-DD. Devuelve null si no encaja.
function fechaIso(v: string): string | null {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(v.trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

// Interpreta el texto de un QR; devuelve los datos si es un QR tributario AEAT.
export function parseAeatQr(text: string): AeatQrData | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  if (!AEAT_HOSTS.includes(url.hostname)) return null;

  // Ojo: "ValidarQRNoVerifactu" contiene "ValidarQR" — comprobar el largo primero.
  let modo: AeatQrData["modo"];
  if (url.pathname.endsWith("/TIKE-CONT/ValidarQRNoVerifactu")) modo = "no_verifactu";
  else if (url.pathname.endsWith("/TIKE-CONT/ValidarQR")) modo = "verifactu";
  else return null;

  const nif = (url.searchParams.get("nif") ?? "").trim().toUpperCase();
  const numSerie = (url.searchParams.get("numserie") ?? "").trim();
  const fecha = fechaIso(url.searchParams.get("fecha") ?? "");
  const importe = parseFloat(url.searchParams.get("importe") ?? "");

  if (!nif || !numSerie || !fecha || !Number.isFinite(importe)) return null;

  return { modo, nifEmisor: nif, numSerie, fecha, importe: round2(importe), url: text.trim() };
}

// Busca un QR tributario en un canvas ya renderizado (foto o página de PDF).
export function decodeAeatQrFromCanvas(canvas: HTMLCanvasElement): AeatQrData | null {
  const ctx = canvas.getContext("2d");
  if (!ctx || canvas.width === 0 || canvas.height === 0) return null;
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const qr = jsQR(data.data, data.width, data.height);
  return qr ? parseAeatQr(qr.data) : null;
}

const soloAlfanum = (s: string) => s.toUpperCase().replace(/[^0-9A-Z]/g, "");

// Aplica los datos del QR sobre la factura extraída por la IA. El QR es la
// fuente de verdad de emisor.nif, número/serie, fecha y total; el modo del
// QR fija además la leyenda VERI*FACTU (la URL es determinista, el OCR no).
export function aplicarQr(inv: ExtractedInvoice, qr: AeatQrData | null): ExtractedInvoice {
  if (!qr) return inv;

  // Si la concatenación serie+número de la IA coincide con el numserie del QR,
  // se respeta su separación; si no, el numserie completo pasa a "numero".
  const coincide =
    soloAlfanum((inv.serie ?? "") + inv.numero) === soloAlfanum(qr.numSerie) &&
    inv.numero !== "";

  return {
    ...inv,
    numero: coincide ? inv.numero : qr.numSerie,
    serie: coincide ? inv.serie : null,
    fechaExpedicion: qr.fecha,
    totalFactura: qr.importe,
    emisor: { ...inv.emisor, nif: qr.nifEmisor },
    verifactu: {
      qrPresente: true,
      qrUrl: qr.url,
      huella: inv.verifactu?.huella ?? null,
      // El modo lo decide el path del QR: con leyenda solo si es verificable.
      leyenda:
        qr.modo === "verifactu"
          ? inv.verifactu?.leyenda || "Factura verificable en la sede electrónica de la AEAT"
          : null,
    },
  };
}

// Campos que el QR confirma (para pre-aceptarlos en la revisión).
export const CAMPOS_QR = ["numero", "serie", "fechaExpedicion", "emisor.nif"] as const;
