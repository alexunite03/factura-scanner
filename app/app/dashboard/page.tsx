"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  FileText,
  Euro,
  Percent,
  Receipt,
  TrendingDown,
  Upload,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useStore } from "@/lib/store";
import { TAX_KIND_LABELS } from "@/lib/spanish-tax";
import type { Stats } from "@/lib/types";

function eur(n: number) {
  return new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(n || 0);
}
function eurCompact(n: number) {
  return new Intl.NumberFormat("es-ES", {
    style: "currency",
    currency: "EUR",
    notation: Math.abs(n) >= 10000 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(n) >= 10000 ? 1 : 2,
  }).format(n || 0);
}

export default function DashboardPage() {
  const { user, facturas } = useStore();
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    if (!user) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/stats?email=${encodeURIComponent(user.email)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { stats: Stats };
      setStats(data.stats);
    } catch {
      toast.error("No se pudieron cargar las estadísticas.");
    } finally {
      setLoading(false);
    }
  }

  // Recarga cuando cambia el nº de facturas (tras guardar) o el usuario.
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.email, facturas.length]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <BarChart3 className="size-6 text-primary" /> Dashboard
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Resumen fiscal de tus facturas guardadas.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={loading} className="gap-1.5">
          <RefreshCw className={cn("size-4", loading && "animate-spin")} /> Actualizar
        </Button>
      </div>

      {loading && !stats ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : !stats || stats.totalFacturas === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-16 text-center">
          <BarChart3 className="size-10 text-muted-foreground/50" />
          <p className="text-sm text-muted-foreground">
            Aún no hay datos. Sube facturas para ver tus estadísticas.
          </p>
          <div className="flex gap-2">
            <Link href="/app/subir" className={cn(buttonVariants(), "gap-1.5")}>
              <Upload className="size-4" /> Subir factura
            </Link>
            <Link href="/app/lote" className={cn(buttonVariants({ variant: "outline" }), "gap-1.5")}>
              Subir un pack
            </Link>
          </div>
        </div>
      ) : (
        <>
          {/* KPIs */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Kpi icon={FileText} label="Facturas" value={String(stats.totalFacturas)} />
            <Kpi icon={Euro} label="Total facturado" value={eurCompact(stats.totalFacturado)} />
            <Kpi icon={Receipt} label="Base imponible" value={eurCompact(stats.totalBases)} />
            <Kpi icon={Euro} label="IVA soportado" value={eurCompact(stats.totalIva)} accent="text-blue-600" />
            <Kpi icon={TrendingDown} label="Retenciones IRPF" value={eurCompact(stats.totalRetenciones)} accent="text-amber-600" />
            <Kpi
              icon={Percent}
              label="Facturas que cuadran"
              value={`${stats.cuadrePct}%`}
              sub={`${stats.cuadranCount}/${stats.totalFacturas}`}
              accent={stats.cuadrePct === 100 ? "text-emerald-600" : "text-amber-600"}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Facturado por mes */}
            <Card title="Facturado por mes">
              {stats.porMes.length === 0 ? (
                <Empty />
              ) : (
                <MonthChart data={stats.porMes} />
              )}
            </Card>

            {/* Desglose por tipo de IVA */}
            <Card title="Base y cuota por tipo de IVA/IGIC">
              {stats.porTipoIva.length === 0 ? (
                <Empty />
              ) : (
                <div className="space-y-3">
                  {stats.porTipoIva.map((t) => (
                    <Bar
                      key={t.tipo}
                      label={`${t.tipo}%`}
                      value={t.base}
                      max={Math.max(...stats.porTipoIva.map((x) => x.base), 1)}
                      right={`${eur(t.base)} · cuota ${eur(t.cuota)} · ${t.count}`}
                    />
                  ))}
                </div>
              )}
            </Card>

            {/* Top emisores */}
            <Card title="Top emisores">
              {stats.topEmisores.length === 0 ? (
                <Empty />
              ) : (
                <div className="space-y-3">
                  {stats.topEmisores.map((e) => (
                    <Bar
                      key={e.nif + e.nombre}
                      label={e.nombre || "(sin nombre)"}
                      value={e.total}
                      max={Math.max(...stats.topEmisores.map((x) => x.total), 1)}
                      right={`${e.count} fra. · ${eur(e.total)}`}
                    />
                  ))}
                </div>
              )}
            </Card>

            {/* Impuesto territorial + menciones */}
            <Card title="Impuesto territorial y menciones">
              <div className="space-y-2">
                {stats.porTaxKind.map((k) => (
                  <div key={k.taxKind} className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">
                      {TAX_KIND_LABELS[k.taxKind] ?? k.taxKind}
                    </span>
                    <span className="tabular-nums font-medium">{k.count}</span>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Chip label="Inversión SP" n={stats.menciones.inversionSp} />
                <Chip label="Exentas" n={stats.menciones.exenta} />
                <Chip label="Intracom." n={stats.menciones.intracom} />
                <Chip label="Recargo eq." n={stats.menciones.recargoEq} />
                <Chip label="VERI*FACTU (ya en AEAT)" n={stats.menciones.verifactu} />
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

// --- subcomponentes ---

function Kpi({
  icon: Icon,
  label,
  value,
  sub,
  accent,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  sub?: string;
  accent?: string;
}) {
  return (
    <div className="rounded-xl border bg-card p-4 transition-shadow hover:shadow-sm">
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <span className={cn("grid size-7 place-items-center rounded-lg bg-muted", accent || "text-primary")}>
          <Icon className="size-4" />
        </span>
        {label}
      </div>
      <div className={cn("mt-3 text-2xl font-semibold tabular-nums", accent)}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <h2 className="mb-4 text-sm font-semibold">{title}</h2>
      {children}
    </div>
  );
}

function Empty() {
  return <p className="py-6 text-center text-sm text-muted-foreground">Sin datos.</p>;
}

function Bar({
  label,
  value,
  max,
  right,
}: {
  label: string;
  value: number;
  max: number;
  right: string;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="truncate font-medium" title={label}>{label}</span>
        <span className="shrink-0 tabular-nums text-muted-foreground">{right}</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-gradient-to-r from-chart-1 to-chart-2"
          style={{ width: `${Math.max((value / max) * 100, 2)}%` }}
        />
      </div>
    </div>
  );
}

function MonthChart({ data }: { data: Stats["porMes"] }) {
  const max = Math.max(...data.map((d) => d.total), 1);
  return (
    <div className="flex h-44 items-end justify-start gap-3 border-b border-border pb-px">
      {data.map((d) => (
        <div key={d.mes} className="flex h-full w-full max-w-14 flex-col items-center justify-end gap-1">
          <span className="text-[10px] tabular-nums text-muted-foreground">
            {Math.round(d.total)}
          </span>
          <div
            className="w-full min-h-[4px] rounded-t-md bg-gradient-to-t from-chart-1 to-chart-1/55"
            style={{ height: `${(d.total / max) * 100}%` }}
            title={`${d.mes}: ${eur(d.total)} (${d.count})`}
          />
          <span className="text-[10px] text-muted-foreground">{d.mes.slice(5)}</span>
        </div>
      ))}
    </div>
  );
}

function Chip({ label, n }: { label: string; n: number }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
        n > 0 ? "border-primary/30 bg-primary/5 text-foreground" : "bg-muted/40 text-muted-foreground"
      )}
    >
      {label} <span className="tabular-nums">{n}</span>
    </span>
  );
}
