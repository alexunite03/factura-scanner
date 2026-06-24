// Exportación a Facturae 3.2.2 (formato oficial de factura electrónica en
// España). XML SIN firma electrónica: para producción habría que firmarlo con
// XAdES, pero un Facturae bien formado ya es importable/demostrable.
//
// Lo entienden Odoo, A3, Sage, Holded y la propia AEAT.

import type { Invoice, Party } from "../types";
import { round2, validarIdentificador } from "../validators";

const esc = (s: string | null | undefined) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const amt = (n: number) => round2(n || 0).toFixed(2);

// Código de tipo impositivo Facturae.
function taxTypeCode(taxKind: Invoice["taxKind"]): string {
  if (taxKind === "IGIC") return "03";
  if (taxKind === "IPSI") return "02";
  return "01"; // IVA
}

function personType(nif: string): "J" | "F" {
  return validarIdentificador(nif).tipo === "CIF" ? "J" : "F";
}

function partyXml(tag: string, p: Party): string {
  const ptype = personType(p.nif);
  const nif = esc(p.nif);
  const dir = esc(p.domicilio || "-");
  const cp = esc(p.cp || "00000");
  const town = esc(p.municipio || "-");
  const prov = esc(p.provincia || "-");

  const address = `
        <AddressInSpain>
          <Address>${dir}</Address>
          <PostCode>${cp}</PostCode>
          <Town>${town}</Town>
          <Province>${prov}</Province>
          <CountryCode>ESP</CountryCode>
        </AddressInSpain>`;

  let identity: string;
  if (ptype === "J") {
    identity = `
      <LegalEntity>
        <CorporateName>${esc(p.nombre || "-")}</CorporateName>${address}
      </LegalEntity>`;
  } else {
    const parts = (p.nombre || "-").trim().split(/\s+/);
    const name = esc(parts[0] || "-");
    const surname = esc(parts.slice(1).join(" ") || "-");
    identity = `
      <Individual>
        <Name>${name}</Name>
        <FirstSurname>${surname}</FirstSurname>${address}
      </Individual>`;
  }

  return `    <${tag}>
      <TaxIdentification>
        <PersonTypeCode>${ptype}</PersonTypeCode>
        <ResidenceTypeCode>R</ResidenceTypeCode>
        <TaxIdentificationNumber>${nif}</TaxIdentificationNumber>
      </TaxIdentification>${identity}
    </${tag}>`;
}

export function toFacturaeXml(inv: Invoice): string {
  const code = taxTypeCode(inv.taxKind);
  const baseBeforeTaxes = round2(inv.sumaBases);
  const totalTaxOutputs = round2(inv.sumaCuotasIva + inv.sumaRecargo);
  const totalWithheld = round2(inv.totalRetencion);
  const invoiceTotal = round2(baseBeforeTaxes + totalTaxOutputs - totalWithheld);
  const reimbursable = round2(inv.totalSuplidos);
  const executable = round2(invoiceTotal + reimbursable);

  // Impuestos repercutidos (IVA/IGIC), una entrada por tipo del desglose.
  // Si la fila lleva recargo de equivalencia, se emite junto a su cuota.
  const taxesOutputs = inv.desglose
    .map((d) => {
      const recargo =
        d.tipoRecargo != null && d.tipoRecargo > 0
          ? `
          <EquivalenceSurcharge>${amt(d.tipoRecargo)}</EquivalenceSurcharge>
          <EquivalenceSurchargeAmount><TotalAmount>${amt(d.cuotaRecargo ?? 0)}</TotalAmount></EquivalenceSurchargeAmount>`
          : "";
      return `        <Tax>
          <TaxTypeCode>${code}</TaxTypeCode>
          <TaxRate>${amt(d.tipoIva)}</TaxRate>
          <TaxableBase><TotalAmount>${amt(d.baseImponible)}</TotalAmount></TaxableBase>
          <TaxAmount><TotalAmount>${amt(d.cuotaIva)}</TotalAmount></TaxAmount>${recargo}
        </Tax>`;
    })
    .join("\n");

  // Retención IRPF (código 04).
  const taxesWithheld = inv.retencion
    ? `      <TaxesWithheld>
        <Tax>
          <TaxTypeCode>04</TaxTypeCode>
          <TaxRate>${amt(inv.retencion.tipo)}</TaxRate>
          <TaxableBase><TotalAmount>${amt(inv.retencion.baseRetencion)}</TotalAmount></TaxableBase>
          <TaxAmount><TotalAmount>${amt(inv.retencion.importe)}</TotalAmount></TaxAmount>
        </Tax>
      </TaxesWithheld>\n`
    : "";

  // Líneas: usa las del detalle o, si no hay, una por tipo del desglose.
  const lineas =
    inv.lineas.length > 0
      ? inv.lineas.map((l) => ({
          desc: l.descripcion || "Concepto",
          qty: l.cantidad ?? 1,
          base: round2(l.baseLinea ?? (l.precioUnitario ?? 0) * (l.cantidad ?? 1)),
          tipo: l.tipoIva ?? inv.desglose[0]?.tipoIva ?? 0,
        }))
      : inv.desglose.map((d) => ({
          desc: `Base al ${d.tipoIva}%`,
          qty: 1,
          base: round2(d.baseImponible),
          tipo: d.tipoIva,
        }));

  const items = lineas
    .map((l) => {
      const cuota = round2((l.base * l.tipo) / 100);
      return `        <InvoiceLine>
          <ItemDescription>${esc(l.desc)}</ItemDescription>
          <Quantity>${amt(l.qty || 1)}</Quantity>
          <UnitOfMeasure>01</UnitOfMeasure>
          <UnitPriceWithoutTax>${amt(l.qty ? l.base / l.qty : l.base)}</UnitPriceWithoutTax>
          <TotalCost>${amt(l.base)}</TotalCost>
          <GrossAmount>${amt(l.base)}</GrossAmount>
          <TaxesOutputs>
            <Tax>
              <TaxTypeCode>${code}</TaxTypeCode>
              <TaxRate>${amt(l.tipo)}</TaxRate>
              <TaxableBase><TotalAmount>${amt(l.base)}</TotalAmount></TaxableBase>
              <TaxAmount><TotalAmount>${amt(cuota)}</TotalAmount></TaxAmount>
            </Tax>
          </TaxesOutputs>
        </InvoiceLine>`;
    })
    .join("\n");

  // FC = factura completa; las rectificativas se distinguen por InvoiceClass OR.
  const docType = "FC";
  const invoiceClass = inv.tipoDocumento === "rectificativa" ? "OR" : "OO";
  const reimbursableTotalLine =
    reimbursable > 0
      ? `        <TotalReimbursableExpenses>${amt(reimbursable)}</TotalReimbursableExpenses>\n`
      : "";

  return `<?xml version="1.0" encoding="UTF-8"?>
<fe:Facturae xmlns:fe="http://www.facturae.gob.es/formato/Versiones/Facturaev3_2_2.xml">
  <FileHeader>
    <SchemaVersion>3.2.2</SchemaVersion>
    <Modality>I</Modality>
    <InvoiceIssuerType>EM</InvoiceIssuerType>
    <Batch>
      <BatchIdentifier>${esc(inv.serie || "")}${esc(inv.numero)}</BatchIdentifier>
      <InvoicesCount>1</InvoicesCount>
      <TotalInvoicesAmount><TotalAmount>${amt(executable)}</TotalAmount></TotalInvoicesAmount>
      <TotalOutstandingAmount><TotalAmount>${amt(executable)}</TotalAmount></TotalOutstandingAmount>
      <TotalExecutableAmount><TotalAmount>${amt(executable)}</TotalAmount></TotalExecutableAmount>
      <InvoiceCurrencyCode>${esc(inv.moneda || "EUR")}</InvoiceCurrencyCode>
    </Batch>
  </FileHeader>
  <Parties>
${partyXml("SellerParty", inv.emisor)}
${partyXml("BuyerParty", inv.receptor)}
  </Parties>
  <Invoices>
    <Invoice>
      <InvoiceHeader>
        <InvoiceNumber>${esc(inv.numero || "S/N")}</InvoiceNumber>
        <InvoiceSeriesCode>${esc(inv.serie || "")}</InvoiceSeriesCode>
        <InvoiceDocumentType>${docType}</InvoiceDocumentType>
        <InvoiceClass>${invoiceClass}</InvoiceClass>
      </InvoiceHeader>
      <InvoiceIssueData>
        <IssueDate>${esc(inv.fechaExpedicion || "")}</IssueDate>
        <InvoiceCurrencyCode>${esc(inv.moneda || "EUR")}</InvoiceCurrencyCode>
        <TaxCurrencyCode>${esc(inv.moneda || "EUR")}</TaxCurrencyCode>
        <LanguageName>es</LanguageName>
      </InvoiceIssueData>
      <TaxesOutputs>
${taxesOutputs}
      </TaxesOutputs>
${taxesWithheld}      <InvoiceTotals>
        <TotalGrossAmount>${amt(baseBeforeTaxes)}</TotalGrossAmount>
        <TotalGrossAmountBeforeTaxes>${amt(baseBeforeTaxes)}</TotalGrossAmountBeforeTaxes>
        <TotalTaxOutputs>${amt(totalTaxOutputs)}</TotalTaxOutputs>
        <TotalTaxesWithheld>${amt(totalWithheld)}</TotalTaxesWithheld>
${reimbursableTotalLine}        <InvoiceTotal>${amt(invoiceTotal)}</InvoiceTotal>
        <TotalOutstandingAmount>${amt(executable)}</TotalOutstandingAmount>
        <TotalExecutableAmount>${amt(executable)}</TotalExecutableAmount>
      </InvoiceTotals>
      <Items>
${items}
      </Items>
    </Invoice>
  </Invoices>
</fe:Facturae>`;
}
