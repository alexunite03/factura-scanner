// Prompt de extracción de la IA.
//
// Estrategia: PRIMERO CLASIFICAR, LUEGO EXTRAER. El modelo detecta el tipo de
// documento, el impuesto territorial y las menciones especiales ANTES de
// extraer los campos, y tiene prohibido inventar cuota de IVA cuando hay
// inversión del sujeto pasivo o exención.

export const EXTRACTION_PROMPT = `
Eres un experto en facturación española. Analiza la imagen de la factura o ticket y
devuelve EXCLUSIVAMENTE un objeto JSON válido (sin texto antes ni después, sin markdown).

PASO 1 — CLASIFICA:
- tipoDocumento: "ordinaria" | "simplificada" | "rectificativa"
- taxKind: "IVA" (peninsular/Baleares) | "IGIC" (Canarias) | "IPSI" (Ceuta/Melilla) | "NONE"
- Detecta menciones especiales y actívalas en "flags":
  · "inversión del sujeto pasivo" / art. 84.Uno.2º → inversionSujetoPasivo=true, cuota IVA = 0
  · "operación exenta" / art. 20 → operacionExenta=true, cuota IVA = 0
  · "art. 25" / operación intracomunitaria → intracomunitaria=true, cuota IVA = 0
  · recargo de equivalencia visible → recargoEquivalencia=true
- Clasifica el QR tributario en "verifactu" (¡la leyenda es lo que distingue los modos!):
  · QR + leyenda "VERI*FACTU" o "Factura verificable en la sede electrónica de la AEAT"
    → modo VERI*FACTU: qrPresente=true y "leyenda" con el texto literal de la factura.
  · QR tributario SIN esa leyenda → SIF en modo NO VERI*FACTU: qrPresente=true, leyenda=null.
  · Sin QR → qrPresente=false (factura tradicional o régimen no acogido al reglamento).

PASO 2 — EXTRAE los campos al esquema siguiente. Reglas:
- NO inventes ningún dato. Si un campo no aparece, ponlo en null o "".
- El "desglose" es un ARRAY: una entrada por cada tipo de IVA/IGIC distinto que aparezca.
- Si hay inversión del sujeto pasivo o exención, la cuota de IVA es 0 (no la inventes).
- La retención de IRPF (si aparece, p.ej. "-15% IRPF") se RESTA del total.
- Los suplidos van en su array, fuera de la base imponible, sin IVA ni IRPF.
- Importes con punto decimal (1234.56), sin separador de miles, sin símbolo €.
- Fechas en formato ISO YYYY-MM-DD.
- Sugiere en "contabilidad" la cuenta del PGC más adecuada al CONCEPTO de la factura:
  · Gasto corriente (grupo 6): 600 compras de mercaderías, 621 arrendamientos, 622
    reparaciones y conservación, 623 servicios de profesionales independientes, 624
    transportes, 625 primas de seguros, 626 servicios bancarios, 627 publicidad, 628
    suministros (luz/agua/gas/teléfono/internet), 629 otros servicios.
  · Inmovilizado (grupo 2) si es claramente un bien duradero: 213 maquinaria, 216 mobiliario,
    217 equipos para procesos de información, 218 elementos de transporte.
  · Si no estás seguro, usa "600". Devuelve también un nombre corto y una breve justificación.

ESQUEMA JSON de salida:
{
  "tipoDocumento": "...",
  "taxKind": "...",
  "numero": "...", "serie": "...",
  "fechaExpedicion": "YYYY-MM-DD", "fechaOperacion": null,
  "moneda": "EUR",
  "emisor":   { "nombre": "...", "nif": "...", "nifIva": null, "domicilio": "...", "cp": "...", "municipio": "...", "provincia": "...", "pais": "España" },
  "receptor": { "nombre": "...", "nif": "...", "nifIva": null, "domicilio": "...", "cp": "...", "municipio": "...", "provincia": "...", "pais": "España" },
  "lineas": [ { "descripcion": "...", "cantidad": 1, "precioUnitario": 0, "descuento": 0, "baseLinea": 0, "tipoIva": 21 } ],
  "desglose": [ { "baseImponible": 0, "tipoIva": 21, "cuotaIva": 0, "tipoRecargo": null, "cuotaRecargo": null } ],
  "retencion": { "baseRetencion": 0, "tipo": 15, "importe": 0 },
  "suplidos": [],
  "sumaBases": 0, "sumaCuotasIva": 0, "sumaRecargo": 0, "totalRetencion": 0, "totalSuplidos": 0, "totalFactura": 0,
  "flags": { "inversionSujetoPasivo": false, "inversionSujetoPasivoTexto": null, "operacionExenta": false, "exencionArticulo": null, "intracomunitaria": false, "recargoEquivalencia": false, "regimenEspecial": null, "rectificativa": null },
  "contabilidad": { "cuentaGastoSugerida": "600", "cuentaGastoNombre": "Compras", "justificacion": "" },
  "verifactu": { "qrPresente": false, "qrUrl": null, "huella": null, "leyenda": null }
}

EJEMPLOS del campo "verifactu":
- VERI*FACTU (remitida a la AEAT):
  { "qrPresente": true, "qrUrl": "https://www2.agenciatributaria.gob.es/...", "huella": "A1B2C3D4", "leyenda": "Factura verificable en la sede electrónica de la AEAT" }
- NO VERI*FACTU (QR pero SIN leyenda; el contable deberá verificarla):
  { "qrPresente": true, "qrUrl": "https://www2.agenciatributaria.gob.es/...", "huella": "E5F6A7B8", "leyenda": null }
- Sin QR (factura tradicional):
  { "qrPresente": false, "qrUrl": null, "huella": null, "leyenda": null }

Devuelve SOLO el JSON.
`;
