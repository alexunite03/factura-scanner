"use client";

// Estado de la sesión (en memoria) + persistencia REAL vía API/SQLite.
// El usuario (login mock) vive en memoria; empresa y facturas se leen/escriben
// en la base de datos a través de las rutas /api/empresa y /api/facturas.

import {
  createContext,
  useContext,
  useState,
  type ReactNode,
} from "react";
import type { DemoUser, EmpresaData, Invoice } from "./types";

interface StoreState {
  user: DemoUser | null;
  empresa: EmpresaData | null;
  facturas: Invoice[];
  esAdmin: boolean; // rol gestor (ADMIN_EMAILS, decidido en el servidor)
  ready: boolean; // datos cargados desde la BD
  login: (email: string) => Promise<{ empresa: EmpresaData | null }>;
  logout: () => void;
  saveEmpresa: (e: EmpresaData) => Promise<void>;
  // `archivo` opcional: el documento original (foto/PDF) que se archiva junto
  // a la factura para que el gestor pueda cotejarla.
  addFactura: (f: Invoice, archivo?: File | null) => Promise<void>;
  removeFactura: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
}

const StoreContext = createContext<StoreState | null>(null);

const qs = (email: string) => encodeURIComponent(email);

// Lanza si la respuesta no es OK: así los llamadores pueden capturar el fallo
// y la UI no marca como guardado algo que el servidor rechazó.
async function ensureOk(res: Response, accion: string): Promise<void> {
  if (res.ok) return;
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  throw new Error(data?.error || `No se pudo ${accion} (HTTP ${res.status}).`);
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<DemoUser | null>(null);
  const [empresa, setEmpresa] = useState<EmpresaData | null>(null);
  const [facturas, setFacturas] = useState<Invoice[]>([]);
  const [esAdmin, setEsAdmin] = useState(false);
  const [ready, setReady] = useState(false);

  async function loadData(email: string) {
    setReady(false);
    try {
      const [eRes, fRes, aRes] = await Promise.all([
        fetch(`/api/empresa?email=${qs(email)}`),
        fetch(`/api/facturas?email=${qs(email)}`),
        fetch(`/api/admin/check?email=${qs(email)}`),
      ]);
      const eJson = (await eRes.json()) as { empresa: EmpresaData | null };
      const fJson = (await fRes.json()) as { facturas: Invoice[] };
      const aJson = (await aRes.json().catch(() => ({ admin: false }))) as { admin?: boolean };
      setEmpresa(eJson.empresa ?? null);
      setFacturas(fJson.facturas ?? []);
      setEsAdmin(!!aJson.admin);
      return { empresa: eJson.empresa ?? null };
    } finally {
      setReady(true);
    }
  }

  const value: StoreState = {
    user,
    empresa,
    facturas,
    esAdmin,
    ready,
    login: async (email) => {
      setUser({ email });
      return loadData(email);
    },
    logout: () => {
      setUser(null);
      setEmpresa(null);
      setFacturas([]);
      setEsAdmin(false);
      setReady(false);
    },
    saveEmpresa: async (e) => {
      if (!user) return;
      const res = await fetch("/api/empresa", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: user.email, empresa: e }),
      });
      await ensureOk(res, "guardar la empresa");
      setEmpresa(e);
    },
    addFactura: async (f, archivo) => {
      if (!user) return;
      let res: Response;
      if (archivo) {
        const form = new FormData();
        form.set("email", user.email);
        form.set("invoice", JSON.stringify(f));
        form.set("archivo", archivo);
        res = await fetch("/api/facturas", { method: "POST", body: form });
      } else {
        res = await fetch("/api/facturas", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: user.email, invoice: f }),
        });
      }
      await ensureOk(res, "guardar la factura");
      // El servidor estampa cuentaProveedor y los metadatos del archivo.
      const data = (await res.json().catch(() => null)) as { invoice?: Invoice } | null;
      const guardada = data?.invoice ?? f;
      setFacturas((prev) => [guardada, ...prev.filter((x) => x.id !== guardada.id)]);
    },
    removeFactura: async (id) => {
      if (!user) return;
      const res = await fetch(`/api/facturas/${id}?email=${qs(user.email)}`, {
        method: "DELETE",
      });
      await ensureOk(res, "eliminar la factura");
      setFacturas((prev) => prev.filter((f) => f.id !== id));
    },
    refresh: async () => {
      if (user) await loadData(user.email);
    },
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreState {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore debe usarse dentro de <StoreProvider>");
  return ctx;
}
