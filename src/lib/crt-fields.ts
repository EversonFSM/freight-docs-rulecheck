import type { ExtractedDoc } from "./extraction-schema";
import { fullestName, partyKey, sameParty, taxIds } from "./party-names";

// Cobertura dos 24 campos do CRT (padrão ALADI). Browser-safe e puro.
export type CoverageStatus = "ok" | "warn" | "div";
export type CrtCoverageCard = { campo: number; nome: string; valor: string; status: CoverageStatus; nota: string };

const txt = (v: unknown) => (v == null || v === "" ? "" : String(v));

export { sameParty };

const NAMES: Record<number, string> = {
  1: "Remetente", 2: "Número do CRT", 3: "Transportador", 4: "Destinatário", 5: "Consignatário", 6: "Notificar a",
  7: "Local e país de emissão", 8: "Local, país e data em que o transportador assume a carga", 9: "Local, país e prazo de entrega",
  10: "Transportadores sucessivos", 11: "Volumes, mercadorias e NCM", 12: "Peso bruto e líquido", 13: "Volume em m³",
  14: "Valor e moeda", 15: "Custos a pagar (frete)", 16: "Declaração do valor das mercadorias", 17: "Documentos anexos",
  18: "Formalidades de alfândega", 19: "Frete externo", 20: "Reembolso contra entrega", 21: "Assinatura do remetente",
  22: "Declarações e observações", 23: "Assinatura e carimbo do transportador", 24: "Assinatura do destinatário",
};
/** Campos que podem legitimamente ficar em branco. */
const OPTIONAL = new Set([5, 6, 10, 20, 24]);

export function buildCrtCoverage(crt: ExtractedDoc, invoices: ExtractedDoc[], known: Partial<Record<number, CoverageStatus>> = {}): CrtCoverageCard[] {
  const n = (v: number | null | undefined) => (v == null ? "" : v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const values: Record<number, string> = {
    1: txt(crt.exporter), 2: txt(crt.doc_number), 3: txt(crt.carrier), 4: txt(crt.importer), 5: txt(crt.consignee), 6: txt(crt.notify_party),
    7: txt(crt.issue_place) || [crt.origin, crt.issue_date].filter(Boolean).join(" · "), 8: txt(crt.pickup_place_date), 9: txt(crt.delivery_place_deadline) || txt(crt.destination),
    10: txt(crt.successive_carriers), 11: txt(crt.packaging_description) || crt.items.map((i) => i.description).filter(Boolean).join("; "),
    12: crt.gross_weight_kg != null || crt.net_weight_kg != null ? `P.B. ${crt.gross_weight_kg ?? "—"} kg · P.L. ${crt.net_weight_kg ?? "—"} kg` : "",
    13: crt.cbm != null ? `${crt.cbm} m³` : "", 14: crt.total_value != null ? `${crt.incoterm ?? ""} ${crt.currency ?? ""} ${n(crt.total_value)}`.trim() : "",
    15: crt.freight_total != null ? `${crt.freight_currency ?? ""} ${n(crt.freight_total)}`.trim() : "",
    16: crt.goods_value_declared != null ? `${crt.goods_value_incoterm ?? ""} ${crt.goods_value_currency ?? ""} ${n(crt.goods_value_declared)}`.trim() : "",
    17: crt.referenced_documents.join(", "), 18: [crt.customs_exit, crt.customs_border].filter(Boolean).join(" / "),
    19: crt.freight_external != null ? `${crt.freight_currency ?? ""} ${n(crt.freight_external)}`.trim() : "",
    20: crt.cod_value != null ? n(crt.cod_value) : "", 21: txt(crt.sender_signature), 22: txt(crt.itinerary) || crt.freight_legs.map((l) => l.description).filter(Boolean).join(" + "),
    23: txt(crt.carrier_signature), 24: txt(crt.consignee_signature),
  };
  const party = (campo: 1 | 4) => {
    const field = campo === 1 ? "exporter" : "importer";
    const results = invoices.map((i) => sameParty(crt[field], i[field])).filter((r): r is boolean => r !== null);
    if (!values[campo] || !results.length) return null;
    return results.every(Boolean) ? "ok" : "div";
  };
  const partyNote = (campo: 1 | 4) => {
    const field = campo === 1 ? "exporter" : "importer";
    const same = invoices.map((i) => i[field]).filter((v) => sameParty(crt[field], v));
    if (!same.length) return "";
    const byId = taxIds(crt[field]).length > 0 && same.some((v) => taxIds(v).length > 0);
    const full = fullestName([crt[field], ...same]);
    const shorter = full && partyKey(full) !== partyKey(crt[field]) ? ` Nome completo na Invoice: ${full}.` : "";
    return `${byId ? "Mesmo CNPJ/identificador fiscal da Invoice." : "Mesmo nome da Invoice (abreviações e forma societária desconsideradas)."}${shorter}`;
  };
  const checks: Partial<Record<number, CoverageStatus | null>> = { 1: party(1), 4: party(4), ...known };
  return Object.keys(NAMES).map(Number).map((campo) => {
    const valor = values[campo]!;
    const check = checks[campo];
    const label = campo === 1 ? "Remetente" : "Destinatário";
    if (check === "div") return { campo, nome: NAMES[campo]!, valor, status: "div", nota: campo === 1 || campo === 4 ? `${label} do CRT difere do indicado na Commercial Invoice.` : "Divergência apontada na auditoria do campo." };
    if (!valor) return OPTIONAL.has(campo)
      ? { campo, nome: NAMES[campo]!, valor: "Em branco", status: "ok", nota: "Campo opcional; em branco é aceito." }
      : { campo, nome: NAMES[campo]!, valor: "Não informado", status: "warn", nota: "Dado não localizado no CRT; confirmar no documento original." };
    if (check === "warn") return { campo, nome: NAMES[campo]!, valor, status: "warn", nota: "Conferência com pendências; ver auditoria do campo." };
    if (check === "ok" && (campo === 1 || campo === 4)) return { campo, nome: NAMES[campo]!, valor, status: "ok", nota: partyNote(campo) || "Conferido com os demais documentos." };
    return { campo, nome: NAMES[campo]!, valor, status: "ok", nota: check === "ok" ? "Conferido com os demais documentos." : "Preenchido; sem cruzamento automático." };
  });
}
