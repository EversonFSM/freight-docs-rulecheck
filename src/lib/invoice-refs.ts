// Campo 17 do CRT x Commercial Invoice: compara estritamente o número da fatura.
const OPS = /\b(shipment|shipping|remessa|embarque|ordem|order|delivery|entrega|pedido|so|po|dn|od|ov|lote|batch|booking)\b/i;
const key = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^0+(?=\d)/, "");

/** Tokens de referências do Campo 17, ignorando códigos operacionais (Shipment No., SO/PO/DN/Delivery). */
export function crtInvoiceRefs(refs: string[]): string[] {
  return refs.flatMap((r) => r.split(/[,;\n]+/)).map((r) => r.trim()).filter((r) => r && !OPS.test(r))
    .map((r) => r.replace(/^(commercial\s+)?(invoice|fatura|factura|inv|fac|ci)\b\.?\s*(n[º°o.]*|no\.?|#)?\s*/i, ""))
    .map(key).filter(Boolean);
}

export function missingInvoiceRefs(invoiceNumbers: (string | null)[], crtRefs: string[]): string[] {
  const set = new Set(crtInvoiceRefs(crtRefs));
  return invoiceNumbers.filter((n): n is string => !!n && !!key(n)).filter((n) => !set.has(key(n)));
}
