"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ScanLine } from "lucide-react";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useStore } from "@/lib/store";

export default function LoginPage() {
  const router = useRouter();
  const { login } = useStore();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  async function submit(mode: "login" | "register") {
    if (!email.trim() || !password.trim()) {
      toast.error("Introduce un email y una contraseña.");
      return;
    }
    // Demo: autenticación simulada; los datos persisten en SQLite por email.
    const { empresa } = await login(email.trim());
    toast.success(
      mode === "register" ? "Cuenta creada (demo)" : "Sesión iniciada"
    );
    // Si ya hay empresa guardada, al dashboard; si no, a configurarla.
    router.push(empresa ? "/app/dashboard" : "/app/empresa");
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center bg-muted/30 px-4 py-12">
      <Link
        href="/"
        className="mb-8 flex items-center gap-2 text-lg font-semibold tracking-tight"
      >
        <ScanLine className="size-6 text-primary" />
        Factura Scanner
      </Link>

      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Acceso a la demo</CardTitle>
          <CardDescription>
            Login simulado para el TFG: no se valida contra ningún servidor.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="login">
            <TabsList className="w-full">
              <TabsTrigger value="login" className="flex-1">
                Iniciar sesión
              </TabsTrigger>
              <TabsTrigger value="register" className="flex-1">
                Registrarse
              </TabsTrigger>
            </TabsList>

            {(["login", "register"] as const).map((mode) => (
              <TabsContent key={mode} value={mode} className="mt-4 space-y-4">
                <div className="space-y-2">
                  <Label htmlFor={`email-${mode}`}>Email</Label>
                  <Input
                    id={`email-${mode}`}
                    type="email"
                    placeholder="cliente@empresa.es"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && submit(mode)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`pass-${mode}`}>Contraseña</Label>
                  <Input
                    id={`pass-${mode}`}
                    type="password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && submit(mode)}
                  />
                </div>
                <Button className="w-full" onClick={() => submit(mode)}>
                  {mode === "register" ? "Crear cuenta" : "Entrar"}
                </Button>
              </TabsContent>
            ))}
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
