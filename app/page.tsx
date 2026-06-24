import Link from "next/link";
import { ScanLine, ShieldCheck, Sparkles, Calculator } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ThemeToggle";
import { cn } from "@/lib/utils";

const FEATURES = [
  {
    icon: Sparkles,
    title: "Extracción con IA",
    desc: "Sube la foto de una factura o ticket y la IA lee todos los campos.",
  },
  {
    icon: ScanLine,
    title: "Concepto a concepto",
    desc: "Revisas y confirmas cada dato: emisor, base, IVA, retención, total.",
  },
  {
    icon: Calculator,
    title: "Cuadre automático",
    desc: "El sistema recalcula los totales y comprueba que la factura cuadra.",
  },
  {
    icon: ShieldCheck,
    title: "NIF/CIF validados",
    desc: "Validación determinista del dígito de control, en código auditable.",
  },
];

export default function Home() {
  return (
    <div className="relative flex flex-1 flex-col">
      {/* Glow de marca tras el hero */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[480px]"
        style={{
          background:
            "radial-gradient(58% 100% at 50% 0%, color-mix(in oklch, var(--primary) 12%, transparent), transparent 72%)",
        }}
      />
      <header className="flex items-center justify-between px-6 py-5 md:px-10">
        <span className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <ScanLine className="size-6 text-primary" />
          Factura Scanner
        </span>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link href="/login" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
            Entrar
          </Link>
        </div>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
        <span className="mb-5 inline-flex items-center gap-1.5 rounded-full border bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
          <Sparkles className="size-3.5" /> Para clientes de la gestoría
        </span>
        <h1 className="max-w-2xl text-4xl font-semibold leading-tight tracking-tight md:text-5xl">
          Escanea tus facturas y confírmalas{" "}
          <span className="text-primary">concepto a concepto</span>
        </h1>
        <p className="mt-5 max-w-xl text-pretty text-muted-foreground md:text-lg">
          Hazle una foto a la factura. La IA extrae los datos y tú los revisas.
          Validamos los NIF/CIF y el cuadre aritmético automáticamente, con todas
          las particularidades de la factura española.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link href="/login" className={cn(buttonVariants({ size: "lg" }), "px-6")}>
            Empezar ahora
          </Link>
          <Link
            href="/app/subir"
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "px-6")}
          >
            Probar la subida
          </Link>
        </div>

        <div className="mt-16 grid w-full max-w-4xl grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(({ icon: Icon, title, desc }) => (
            <div
              key={title}
              className="rounded-xl border bg-card p-5 text-left shadow-xs transition duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md"
            >
              <span className="mb-3 grid size-10 place-items-center rounded-lg bg-primary/10 text-primary">
                <Icon className="size-5" />
              </span>
              <h3 className="font-medium">{title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{desc}</p>
            </div>
          ))}
        </div>
      </main>

      <footer className="border-t px-6 py-6 text-center text-xs text-muted-foreground">
        Proyecto TFG · Demo de gestoría de nueva generación · La IA solo extrae;
        la validación se hace en código.
      </footer>
    </div>
  );
}
