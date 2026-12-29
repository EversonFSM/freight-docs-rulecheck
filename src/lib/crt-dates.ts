import type { ExtractedDoc } from "./extraction-schema";
import { parseDate } from "./due-validity";

// Datas do CRT x Commercial Invoice. Browser-safe e puro.
export type CrtDateCampo = 7 | 21 | 23 | 24;
export type CrtDateCheck = {
  campo: CrtDateCampo;
  nome: string;
  atual: string;
  sugerido: string;
  status: "ok" | "warn" | "div";
  motivo: string;
  crtDate: string | null;
  referenceDate: string | null;
};

const NAMES: Record<CrtDateCampo, string> = {
  7: "Local, país e data de emissão",
  21: "Assinatura do remetente",
  23: "Assinatura e carimbo do transportador",
  24: "Assinatura do destinatário",
};
const DATE_PATTERN = /\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4}/;
const formatBr = (date: Date) => date.toLocaleDateString("pt-BR", { timeZone: "UTC" });

const joinTextAndDate = (text: string | null | undefined, date: string | null | undefined) => {
  const value = text?.trim() ?? "";
  const day = date?.trim() ?? "";
  if (!value) return day;
  if (!day || DATE_PATTERN.test(value)) return value;
  return `${value} - ${day}`;
};

/** Texto exibido no card, mantendo o local/nome e acrescentando a data separada quando necessário. */
export function crtDateFieldText(crt: ExtractedDoc, campo: CrtDateCampo): string {
  if (campo === 7) return joinTextAndDate(crt.issue_place || crt.origin, crt.issue_date);
  if (campo === 21) return joinTextAndDate(crt.sender_signature, crt.sender_signature_date);
  if (campo === 23) return joinTextAndDate(crt.carrier_signature, crt.carrier_signature_date);
  return joinTextAndDate(crt.consignee_signature, crt.consignee_signature_date);
}

const dedicatedDate = (crt: ExtractedDoc, campo: CrtDateCampo) => {
  if (campo === 7) return crt.issue_date;
  if (campo === 21) return crt.sender_signature_date;
  if (campo === 23) return crt.carrier_signature_date;
  return crt.consignee_signature_date;
};

const replaceDate = (text: string, date: string) => text.replace(DATE_PATTERN, date);

function latestInvoiceReference(invoices: ExtractedDoc[]) {
  let latest: { date: Date; invoice: ExtractedDoc } | null = null;
  for (const invoice of invoices) {
    const date = parseDate(invoice.issue_date);
    if (date && (!latest || date.getTime() > latest.date.getTime())) latest = { date, invoice };
  }
  if (!latest) return null;
  const number = latest.invoice.doc_number?.trim();
  return { date: latest.date, text: formatBr(latest.date), label: `Commercial Invoice${number ? ` ${number}` : ""}` };
}

export function reconcileCrtDates(crt: ExtractedDoc, invoices: ExtractedDoc[]): CrtDateCheck[] {
  const reference = latestInvoiceReference(invoices);
  return ([7, 21, 23, 24] as const).map((campo) => {
    const atual = crtDateFieldText(crt, campo);
    const parsed = parseDate(atual) ?? parseDate(dedicatedDate(crt, campo));
    const crtDate = parsed ? formatBr(parsed) : null;
    const base = { campo, nome: NAMES[campo], atual: atual || "—", crtDate, referenceDate: reference?.text ?? null };
    if (!reference) return {
      ...base,
      sugerido: "—",
      status: "warn" as const,
      motivo: `Data da Commercial Invoice ausente ou ilegível; não foi possível conferir o Campo ${campo}. Confirmar a data da fatura, sem preencher por suposição.`,
    };
    if (!parsed) return {
      ...base,
      sugerido: "—",
      status: "warn" as const,
      motivo: `Data do Campo ${campo} não identificada no CRT. Data de referência: ${reference.label} ${reference.text}. Confirmar no documento original, sem preencher por suposição.`,
    };
    const current = formatBr(parsed);
    if (current === reference.text) return {
      ...base,
      sugerido: campo === 7 ? atual : reference.text,
      status: "ok" as const,
      motivo: `Data do CRT (${current}) confere com a data da ${reference.label} (${reference.text}).`,
    };
    return {
      ...base,
      sugerido: campo === 7 ? replaceDate(atual, reference.text) : reference.text,
      status: "div" as const,
      motivo: `Data do CRT (${current}) difere da data da ${reference.label} (${reference.text}). A data do CRT deve ser igual à data da fatura.`,
    };
  });
}
