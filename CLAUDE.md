# CLAUDE.md — WebApp Escáner de Facturas con IA

WebApp para que un cliente de una gestoría suba la **foto de una factura o ticket**, la
procese una **IA de visión gratuita** (Groq u OpenRouter) y vaya **confirmando concepto a
concepto** los datos extraídos (CIF emisor/receptor, base, tipo de IVA, cuota, retención
IRPF, total…). Forma parte de una gestoría de nueva generación y se documenta en un TFG.

Contempla las particularidades de la factura española: inversión del sujeto pasivo,
retención de IRPF de profesionales, recargo de equivalencia, IGIC (Canarias), operaciones
intracomunitarias, suplidos, operaciones exentas y marcadores VERI*FACTU.

---

## Estado real de la implementación (IMPORTANTE — difiere de los docs originales)

El proyecto se generó con `create-next-app@latest`, que en este entorno instala el stack
moderno. Las guías originales asumían Next 14 + shadcn/Radix clásico; lo realmente instalado
y fijado es:

- **Next.js 16.2.7** (App Router, Turbopack) + **React 19.2.4** — versión *fijada* a propósito
  en `package.json` (el `latest` resolvía a una preview con binario SWC roto).
- **Tailwind CSS v4** (config en `app/globals.css` con `@theme`, color base `neutral`).
- **shadcn/ui v4 con primitivas Radix** (`radix-ui`), preset `radix-nova`. Aquí **sí** valen
  `Button asChild` y `Accordion type="single|multiple"` (a diferencia del proyecto hermano
  `../asesoria`, que usa base-ui).
- **lucide-react** para iconos. **sonner** para toasts. **next-themes** (dependencia de sonner).
- **pdfjs-dist** (renderizado de PDF a imagen en el cliente) y **node:sqlite** (BD real,
  integrada en Node 25, sin dependencias ni compilación). `@types/node` se subió a 25.x
  para tener los tipos de `node:sqlite`.
- El servidor de desarrollo de la demo corre en el **puerto 3007** (ver `../.claude/launch.json`,
  configuración `factura-scanner`) para no chocar con `asesoria` (3000).
- `lib/store` es **`.tsx`** (no `.ts`) porque exporta JSX.

La clave de la API vive SOLO en `.env.local` y se usa exclusivamente desde la API route del
servidor (`app/api/extract/route.ts`); nunca llega al navegador.

### Persistencia (BASE DE DATOS REAL)

- La sesión del usuario (login mock) vive en memoria; **empresa y facturas se persisten en
  SQLite** (`data/facturas.db`, gitignored) vía `lib/db.ts` y las rutas `/api/empresa`,
  `/api/facturas`, `/api/facturas/[id]` y `/api/stats`. Los datos se escopan por email.
- Esquema: `empresas` (por email), `invoices` (columnas consultables + JSON íntegro) y
  `tax_breakdown` (TABLA HIJA que normaliza el desglose por tipo de IVA, 1→N). El dashboard
  agrega desde estas tablas en SQL.

### Funciones añadidas

- **PDF**: `lib/pdf.ts` renderiza cada página con pdf.js a JPEG; `/api/extract` acepta
  `imageDataUrls[]` y manda varias imágenes (PDF multipágina = una factura). El worker está
  en `public/pdf.worker.min.mjs`.
- **Lote** (`/app/lote`): subida múltiple, procesado secuencial con barra de progreso,
  tabla de resultados (cuadre/NIF) y "Guardar todas".
- **Dashboard** (`/app/dashboard`, ruta por defecto tras login): KPIs + gráficos en SVG/CSS
  (sin librería) desde `/api/stats`.
- **Revisión a pantalla completa** (`components/ReviewWorkspace.tsx` + `DocumentViewer.tsx`):
  overlay `fixed inset-0` con el documento a la izquierda (visor con zoom y páginas) y la
  `InvoiceReview` a la derecha; cabecera con contador y Anterior/Siguiente (también flechas
  ← →, sin secuestrar la escritura en inputs; Esc cierra). En `/app/lote` navega entre las
  facturas listas y, al guardar, marca «Guardada» y **auto-avanza** a la siguiente; en
  `/app/subir`, botón «Abrir en grande» para un único documento.
- **QR tributario (RD 1007/2023)**: `lib/qr.ts` decodifica el QR con **jsqr** en el cliente
  (sobre los canvas que ya generan `UploadDropzone`/`lib/pdf.ts`) y parsea la URL de cotejo
  AEAT (`nif`, `numserie`, `fecha` DD-MM-AAAA, `importe`). El **path** distingue el modo:
  `ValidarQR` = VERI*FACTU (remitida a la AEAT), `ValidarQRNoVerifactu` = NO VERI*FACTU.
  Esos 4 campos son AUTORITATIVOS: `aplicarQr` los impone sobre lo extraído por la IA y en
  la revisión nacen pre-aceptados (banner azul). Helper de modo: `modoVerifactu()` en
  `lib/spanish-tax.ts` (la columna `verifactu` de SQLite solo cuenta las de leyenda/QR
  verificable).
- **Archivado del original**: al guardar, la foto/PDF se sube por multipart a
  `POST /api/facturas` y se guarda en `data/uploads/<sha256>.<ext>` (gitignored, deduplica).
  Se sirve SOLO vía `GET /api/facturas/[id]/archivo` con control de dueño/gestor (nunca
  desde `/public`). Máx. 15 MB; mimes en `lib/archivo.ts`.
- **Gestor (contable)**: emails en `ADMIN_EMAILS` (.env.local). Vista `/app/admin` con la
  cola de verificación: las VERI*FACTU **no requieren verificación** (ya constan en la
  AEAT); el resto (No VERI*FACTU y regímenes no acogidos) se coteja contra el documento
  original y se marca `estado: "verificada"` (+ `verificadaPor/verificadaEn`). Rutas
  `/api/admin/check` y `/api/admin/facturas` (GET/PATCH), rol en `lib/admin.ts`.

---

## Flujo de la aplicación (UX)

```
1. Login / Registro (mock)               → /login
2. Dashboard (resumen fiscal)            → /app/dashboard   (ruta por defecto)
3. Datos de mi empresa (= receptor)      → /app/empresa     (valida NIF/CIF en vivo)
4. Subir factura (cámara/archivo/PDF)    → /app/subir       (imagen o PDF → base64)
   o un pack de varias                   → /app/lote
5. Procesado IA                          → POST /api/extract (1+ imágenes)
6. Revisión concepto a concepto          → InvoiceReview (Accordion + ConceptCard)
7. Validación automática                 → NIF/CIF (módulo 23 / CIF) + cuadre aritmético
8. Guardar (SQLite) → "Mis facturas"     → /app/facturas
9. Listado + exportar CSV                → /app/facturas
```

La sesión del usuario es en memoria (al recargar, vuelve a /login); **empresa y facturas
persisten en SQLite** entre sesiones.

---

## Variables de entorno — `.env.local` (NO se sube a git)

```env
AI_PROVIDER=groq                                  # "groq" | "openrouter"
GROQ_API_KEY=gsk_...                              # https://console.groq.com → API Keys
AI_MODEL=meta-llama/llama-4-scout-17b-16e-instruct  # modelo de VISIÓN (verifica el vigente)
# Alternativa OpenRouter:
# OPENROUTER_API_KEY=sk-or-...
# AI_MODEL=meta-llama/llama-3.2-90b-vision-instruct:free

# Gestor (contable): ven y verifican las facturas de todos los clientes
ADMIN_EMAILS=gestor@gestoria.es
```

> Los modelos cambian a menudo. El código lee `AI_MODEL` de la env, **nunca** lo hardcodea.
> Tras cambiar `.env.local`, reinicia el servidor.

---

## Estructura de archivos (real)

```
app/
  layout.tsx                 ← fuentes (Geist → --font-sans), metadata, <Providers>
  globals.css                ← Tailwind v4 + tokens shadcn (neutral)
  page.tsx                   ← landing simple con CTA a /login
  (auth)/login/page.tsx      ← login/registro mock (Tabs)
  app/
    layout.tsx               ← guarda de sesión + sidebar + <main>
    dashboard/page.tsx       ← KPIs + gráficos (SVG/CSS) desde /api/stats
    empresa/page.tsx         ← datos de mi empresa (receptor por defecto)
    subir/page.tsx           ← subida (img/PDF) + llamada IA + revisión
    lote/page.tsx            ← subida por lotes (pack) + tabla de resultados
    facturas/page.tsx        ← listado + detalle (Dialog) + exportar CSV
  api/
    extract/route.ts         ← SERVIDOR: Groq/OpenRouter (1+ imágenes), limpia y normaliza
    empresa/route.ts         ← GET/PUT empresa (SQLite)
    facturas/route.ts        ← GET/POST facturas (SQLite)
    facturas/[id]/route.ts   ← DELETE factura
    stats/route.ts           ← GET agregados para el dashboard

components/
  Providers.tsx              ← StoreProvider + Toaster
  AppSidebar.tsx             ← nav (desktop aside + barra superior móvil)
  UploadDropzone.tsx         ← drag&drop + cámara + compresión; exporta fileToImages()
  ConceptCard.tsx            ← tarjeta de un campo: Aceptar ✓ / Editar ✏️ (controlada)
  InvoiceReview.tsx          ← orquesta la revisión por secciones (Accordion)
  ValidationBadge.tsx        ← badge verde/rojo
  ui/                        ← shadcn

lib/
  types.ts                   ← modelo de datos (desglose = ARRAY) + Stats
  spanish-tax.ts             ← constantes IVA/IGIC/IRPF/recargo
  validators.ts              ← NIF/NIE/CIF (módulo 23) + recalcularTotales + comprobarCuadre
  normalize.ts               ← normaliza el JSON crudo de la IA + buildInvoice
  ai-prompt.ts               ← EXTRACTION_PROMPT (clasificar → extraer)
  pdf.ts                     ← pdf.js: PDF → imágenes JPEG (cliente)
  db.ts                      ← node:sqlite (server-only): empresas, invoices, tax_breakdown, stats
  accounting.ts              ← PGC, SL/autónomo, bien de inversión, construirAsiento/LibroRegistro
  export/facturae.ts         ← Facturae 3.2.2 XML (sin firma)
  export/contable.ts         ← CSV asientos/libro registro + descargas (Facturae, CSV)
  csv.ts                     ← exportación CSV del listado (Excel español: ; y coma decimal)
  store.tsx                  ← sesión en memoria + persistencia vía API (Context)
  utils.ts                   ← cn()
```

### Exportación y contabilidad (capa `lib/export/`)

- **Detección automática SL/autónomo** desde el NIF del receptor (CIF→sociedad,
  NIF/NIE→persona física). Sociedad ⇒ **asiento por partida doble** con cuentas del PGC
  (600/210, 472, 477, 4751, 400/410); autónomo ⇒ **libro registro** de facturas recibidas.
- **`construirAsiento`** cubre los casos especiales y siempre cuadra (debe=haber): recargo
  de equivalencia (IVA+recargo al coste, no deducible) e inversión del sujeto pasivo /
  intracomunitaria (autorrepercusión 472↔477).
- **Bien de inversión** (art. 108 LIVA): umbral 3.005,06 € y excepciones; toggle en la
  revisión (`esBienInversion`) → cuenta de inmovilizado (2xx) y nota de regularización (5 años).
- **Subcuenta por tercero (cada CIF su cuenta)**: tabla `terceros` en SQLite asigna un
  correlativo estable por (email, NIF); al guardar se estampa `cuentaProveedor` =
  `400`+correlativo (40000001, 40000002…). En Odoo el equivalente es el partner por NIF
  (el CSV lleva el NIF para casarlo).
- **Subcuenta de gasto sugerida por la IA**: el prompt pide la cuenta del PGC según el
  concepto (623 profesionales, 628 suministros, 621 alquiler…); el usuario la confirma o
  cambia en la revisión (`cuentaGasto`); si la IA duda, cae a 600.
- **Exportación**: Facturae 3.2.2 XML (`toFacturaeXml`) y CSV contable (asientos o libro
  registro), por factura (detalle) o en bloque (Mis facturas). Botones en `/app/facturas`.

---

## Modelo de datos (lib/types.ts) — normalizado

El desglose de impuestos es un **array** (`TaxBreakdown[]`, una fila por tipo), no campos
sueltos: es lo más importante del diseño, porque las facturas multitipo, el recargo de
equivalencia y la inversión del sujeto pasivo rompen cualquier esquema plano. Ver `Invoice`,
`Party`, `TaxBreakdown`, `Retencion`, `Suplido`, `InvoiceFlags`, `VerifactuInfo`.

---

## Validación determinista en código (lib/validators.ts)

La IA solo **extrae**; la validación se hace en código (determinista y auditable):

1. **NIF/DNI**: 8 dígitos + letra = `"TRWAGMYFPDXBNJZSQVHLCKE"[n % 23]`.
2. **NIE**: X/Y/Z → 0/1/2, luego mismo módulo 23.
3. **CIF**: letra + 7 dígitos + control; pares se suman, impares ×2 sumando dígitos,
   control = `(10 − unidad) % 10`; letra o número según la letra de entidad.
4. **Cuadre** (tolerancia ±0,01 €):
   `Total = Σ base + Σ cuota IVA + Σ recargo − retención IRPF + suplidos`.

**Matiz clave del cuadre:** `totalFactura` se guarda como el **total declarado/impreso** en
la factura; las sumas (`sumaBases`, `sumaCuotasIva`, …) se **recalculan**. `comprobarCuadre`
compara el declarado contra la suma del desglose → si difieren, hay descuadre. Por eso
`normalize.ts` y `buildInvoice` recalculan las sumas pero **preservan** `totalFactura`.

---

## Prompt de extracción (lib/ai-prompt.ts) — clasificar antes de extraer

El prompt obliga al modelo a (1) CLASIFICAR (tipo de documento, impuesto territorial,
menciones especiales) y (2) EXTRAER al esquema JSON, con la regla de **no inventar cuota de
IVA** cuando hay inversión del sujeto pasivo, exención o intracomunitaria (cuota = 0). El
back-end (`app/api/extract/route.ts`) limpia la respuesta (quita ```json), hace `JSON.parse`,
normaliza y **recalcula** las sumas.

---

## Convenciones de código

- TypeScript estricto. `"use client"` en componentes con hooks.
- Tailwind para todo; `cn()` de `@/lib/utils`. Componentes shadcn desde `@/components/ui/...`.
- Sin `<form>` HTML nativo: handlers (`onClick`/`onChange`) + componentes shadcn.
- Mobile-first; cámara con `<input type="file" accept="image/*" capture="environment">`.
- Sin imágenes externas.

## Diseño (sistema visual)

- **Color de marca**: azul índigo (`oklch(~0.55 0.18 263)`) como `--primary`/`--ring` (claro y
  oscuro) en `app/globals.css`. Botones primarios, enlaces de marca y nav activo lo usan.
- **Paleta de gráficos**: `--chart-1..5` = azul · cian · verde · ámbar · violeta (no la escala
  de gris por defecto de shadcn). Las barras del dashboard usan degradados `from-chart-1`.
- **Modo oscuro**: `next-themes` (`ThemeProvider attribute="class"` en `Providers.tsx`,
  `suppressHydrationWarning` en `<html>`). Toggle sol/luna en `components/ThemeToggle.tsx`
  (con guard `mounted`), presente en el sidebar y la cabecera de la landing.
- **Toasts**: `sonner` con `richColors position="bottom-right"`.

## Lo que NO debes hacer

- NO exponer la API key en el cliente. Solo en la API route del servidor.
- NO hardcodear el modelo: leerlo de `AI_MODEL`.
- NO inventar datos fiscales (ni en el prompt ni en el código).
- NO usar `<form>` nativo, ni localStorage/sessionStorage.
- NO añadir librerías pesadas (Framer Motion, Redux, etc.).
- NO subir `.env.local` al repositorio.

---

## Comandos útiles

```bash
npm run dev          # http://localhost:3000 (o -p 3007 vía la config de preview)
npm run build        # build de producción (typecheck + lint)
npx shadcn@latest add [componente] -b radix
```
