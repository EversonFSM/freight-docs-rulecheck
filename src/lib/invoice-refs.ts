// Campo 17 do CRT x Commercial Invoice: compara estritamente o número da fatura.
const OPS = /\b(shipment|shipping|remessa|embarque|ordem|order|delivery|entrega|pedido|so|po|dn|od|ov|lote|batch|booking)\b/i;
const LABEL = /^(?:(?:commercial\s+)?(?:invoices?|faturas?|facturas?|inv|fac|ci|fc)\b\.?|n[º°o.]+|no\.?|#)\s*(?:n[º°o.]+|no\.?|#)?\s*[:：]?\s*/i;
const key = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^0+(?=\d)/, "");

/** Tokens de referências do Campo 17, ignorando códigos operacionais (Shipment No., SO/PO/DN/Delivery). */
export function crtInvoiceRefs(refs: string[]): string[] {
  const keys = refs.flatMap((r) => r.split(/[,;\n]+|\s+(?:e|and)\s+/i)).flatMap((part) => {
    const value = part.trim().replace(LABEL, "");
    // Uma barra separa números apenas quando todo o trecho é uma lista numérica;
    // assim, o formato INV-2024/0153 continua sendo uma única fatura.
    const values = /^\d+(?:\s*\/\s*\d+)+$/.test(value) ? value.split(/\s*\/\s*/) : [value];
    return values.map((v) => v.trim()).filter((v) => v && !OPS.test(v)).map(key).filter(Boolean);
  });
  return [...new Set(keys)];
}

export function missingInvoiceRefs(invoiceNumbers: (string | null)[], crtRefs: string[]): string[] {
  const set = new Set(crtInvoiceRefs(crtRefs));
  const seen = new Set<string>();
  return invoiceNumbers.filter((n): n is string => !!n && !!key(n)).filter((n) => {
    const k = key(n);
    if (seen.has(k)) return false;
    seen.add(k);
    return !set.has(k);
  });
}

/** Mantém o texto atual e acrescenta apenas faturas que ainda não foram citadas. */
export function suggestInvoiceRefs(crtRefs: string[], invoiceNumbers: (string | null)[]): string {
  const current = crtRefs.map((r) => r.trim()).filter(Boolean);
  return [...current, ...missingInvoiceRefs(invoiceNumbers, crtRefs)].join(", ");
}
