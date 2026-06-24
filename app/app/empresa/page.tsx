"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ValidationBadge } from "@/components/ValidationBadge";
import { useStore } from "@/lib/store";
import { validarIdentificador } from "@/lib/validators";
import type { EmpresaData, RegimenIva } from "@/lib/types";

const REGIMENES: { value: RegimenIva; label: string }[] = [
  { value: "general", label: "Régimen general" },
  { value: "recargo_equivalencia", label: "Recargo de equivalencia" },
  { value: "simplificado", label: "Régimen simplificado (módulos)" },
  { value: "exento", label: "Exento" },
  { value: "agricultura", label: "Agricultura/ganadería (REAGP)" },
];

const EMPTY: EmpresaData = {
  nombre: "",
  nif: "",
  domicilio: "",
  cp: "",
  municipio: "",
  provincia: "",
  pais: "España",
  regimenIva: "general",
};

export default function EmpresaPage() {
  const router = useRouter();
  const { empresa, saveEmpresa } = useStore();
  const [form, setForm] = useState<EmpresaData>(empresa ?? EMPTY);

  function set<K extends keyof EmpresaData>(key: K, value: EmpresaData[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  const nifValid = form.nif.trim() ? validarIdentificador(form.nif).valido : null;

  async function handleSave() {
    if (!form.nombre.trim() || !form.nif.trim()) {
      toast.error("La razón social y el NIF/CIF son obligatorios.");
      return;
    }
    try {
      await saveEmpresa(form);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudieron guardar los datos.");
      return;
    }
    toast.success("Datos de la empresa guardados.");
    router.push("/app/subir");
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <Building2 className="size-6 text-primary" /> Datos de mi empresa
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Se usan como <strong>receptor</strong> por defecto al revisar tus
          facturas.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Identificación fiscal</CardTitle>
          <CardDescription>Razón social y NIF/CIF de tu negocio.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="nombre">Razón social o nombre *</Label>
            <Input
              id="nombre"
              value={form.nombre}
              onChange={(e) => set("nombre", e.target.value)}
              placeholder="Mi Empresa, S.L."
            />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="nif">NIF / CIF *</Label>
              <ValidationBadge valid={nifValid} />
            </div>
            <Input
              id="nif"
              value={form.nif}
              onChange={(e) => set("nif", e.target.value.toUpperCase())}
              placeholder="B12345678"
              aria-invalid={nifValid === false}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="regimen">Régimen de IVA</Label>
            <Select
              value={form.regimenIva}
              onValueChange={(v) => set("regimenIva", v as RegimenIva)}
            >
              <SelectTrigger id="regimen" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REGIMENES.map((r) => (
                  <SelectItem key={r.value} value={r.value}>
                    {r.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Domicilio fiscal</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="domicilio">Dirección</Label>
            <Input
              id="domicilio"
              value={form.domicilio ?? ""}
              onChange={(e) => set("domicilio", e.target.value)}
              placeholder="Calle Mayor, 1"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="cp">Código postal</Label>
            <Input
              id="cp"
              value={form.cp ?? ""}
              onChange={(e) => set("cp", e.target.value)}
              placeholder="28013"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="municipio">Municipio</Label>
            <Input
              id="municipio"
              value={form.municipio ?? ""}
              onChange={(e) => set("municipio", e.target.value)}
              placeholder="Madrid"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="provincia">Provincia</Label>
            <Input
              id="provincia"
              value={form.provincia ?? ""}
              onChange={(e) => set("provincia", e.target.value)}
              placeholder="Madrid"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pais">País</Label>
            <Input
              id="pais"
              value={form.pais ?? ""}
              onChange={(e) => set("pais", e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button onClick={handleSave} className="gap-2">
          <Save className="size-4" /> Guardar y continuar
        </Button>
      </div>
    </div>
  );
}
