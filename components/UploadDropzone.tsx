"use client";

import { useRef, useState } from "react";
import { Camera, ImageUp, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { pdfToImages } from "@/lib/pdf";
import { decodeAeatQrFromCanvas, type AeatQrData } from "@/lib/qr";

const MAX_DIM = 1600; // px — comprimir para no agotar límites de la API gratuita
const JPEG_QUALITY = 0.82;

// Comprime una imagen a JPEG y, de paso, busca el QR tributario en el canvas.
function compressImage(file: File): Promise<{ image: string; qr: AeatQrData | null }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("No se pudo leer el archivo."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("No se pudo cargar la imagen."));
      img.onload = () => {
        const scale = Math.min(1, MAX_DIM / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("Canvas no disponible."));
        ctx.drawImage(img, 0, 0, w, h);
        resolve({
          image: canvas.toDataURL("image/jpeg", JPEG_QUALITY),
          qr: decodeAeatQrFromCanvas(canvas),
        });
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

// Resultado de procesar un archivo subido: imágenes para la IA, el QR
// tributario si se pudo leer, y el archivo original (para archivarlo).
export interface UploadResult {
  images: string[];
  qr: AeatQrData | null;
  file: File;
}

// Convierte un archivo (imagen o PDF) en imágenes JPEG y busca el QR tributario.
export async function fileToImages(file: File): Promise<UploadResult> {
  if (file.type.startsWith("image/")) {
    const { image, qr } = await compressImage(file);
    return { images: [image], qr, file };
  }
  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
    let qr: AeatQrData | null = null;
    const imgs = await pdfToImages(file, undefined, (canvas) => {
      qr = decodeAeatQrFromCanvas(canvas);
      return qr !== null;
    });
    if (imgs.length === 0) throw new Error("El PDF no tiene páginas legibles.");
    return { images: imgs, qr, file };
  }
  throw new Error("Formato no soportado. Sube una imagen (JPG/PNG) o un PDF.");
}

export function UploadDropzone({
  onUpload,
  disabled,
}: {
  onUpload: (result: UploadResult) => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [reading, setReading] = useState(false);

  async function handleFile(file: File | undefined | null) {
    if (!file) return;
    setReading(true);
    try {
      onUpload(await fileToImages(file));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error leyendo el archivo.");
    } finally {
      setReading(false);
    }
  }

  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(e) =>
          (e.key === "Enter" || e.key === " ") && !disabled && inputRef.current?.click()
        }
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!disabled) handleFile(e.dataTransfer.files?.[0]);
        }}
        className={cn(
          "flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-10 text-center transition-colors",
          dragging ? "border-primary bg-primary/5" : "border-border bg-muted/30",
          disabled ? "pointer-events-none opacity-60" : "cursor-pointer hover:bg-muted/50"
        )}
      >
        {reading ? (
          <Loader2 className="size-8 animate-spin text-muted-foreground" />
        ) : (
          <ImageUp className="size-8 text-muted-foreground" />
        )}
        <div>
          <p className="font-medium">Arrastra una factura o haz clic para subir</p>
          <p className="text-sm text-muted-foreground">
            JPG, PNG o PDF · La imagen se comprime antes de enviarla
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={(e) => {
              e.stopPropagation();
              inputRef.current?.click();
            }}
          >
            <ImageUp className="size-4" /> Elegir archivo
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={(e) => {
              e.stopPropagation();
              cameraRef.current?.click();
            }}
          >
            <Camera className="size-4" /> Hacer foto
          </Button>
        </div>
      </div>

      {/* Selección de archivo */}
      <input
        ref={inputRef}
        type="file"
        accept="image/*,application/pdf"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />
      {/* Captura por cámara en móvil */}
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />
    </div>
  );
}
