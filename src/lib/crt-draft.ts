import type { ExtractedDoc } from "./extraction-schema";
import { nfOf, nfLabel, type NfRef } from "./nfe-link";
import { packageComposition, compositionText } from "./packaging";

/**
 * Draft do CRT a partir da documentação do cliente (Invoice, Packing List, NF-e).
 * Browser-safe e puro. Nunca inventa valores: o que não está nos documentos fica "A preencher".
 */
export type DraftStatus = "ok" | "warn";
export type CrtDraftField = { campo: number; nome: string; valor: string; status: DraftStatus; fonte: string };

export const TO_FILL = "A preencher";
const n = (v: number | null, d = 2) => (v == null ? null : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const sum = (docs: ExtractedDoc[], k: keyof ExtractedDoc) => {
  const vals = docs.map((d) => d[k]).filter((v): v is number => typeof v === "number");
  return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
};
const uniq = (vals: (string | null | undefined)[]) => [...new Set(vals.map((v) => v?.trim()).filter((v): v is string => !!v))];
/** Single agreed value across documents; conflicting values return null with the list. */
const agreed = (vals: (string | null | undefined)[]) => {
  const u = uniq(vals);
  const byKey = new Map(u.map((v) => [v.toUpperCase().replace(/[^A-Z0-9]/g, ""), v]));
  return { value: byKey.size === 1 ? u[0]! : null, all: u };
};
/** Frete a pagar no destino (collect) para Incoterms grupo E/F; pago na origem (prepaid) para C/D. */
export function freightPaymentFor(incoterm: string | null): "collect" | "prepaid" | null {
  const i = (incoterm ?? "").toUpperCase().trim();
  if (["EXW", "FCA", "FAS", "FOB"].includes(i)) return "collect";
  if (["CPT", "CIP", "CFR", "CIF", "DAP", "DPU", "DDP"].includes(i)) return "prepaid";
  return null;
}

export function buildCrtDraft({ invoices, packings, nfs }: { invoices: ExtractedDoc[]; packings: ExtractedDoc[]; nfs: ExtractedDoc[] }): CrtDraftField[] {
  const f = (campo: number, nome: string, valor: string | null, fonte: string, conflict?: string): CrtDraftField =>
    valor ? { campo, nome, valor, status: "ok", fonte } : { campo, nome, valor: conflict ?? TO_FILL, status: "warn", fonte };
  const conflict = (all: string[]) => (all.length > 1 ? `Conflito entre documentos: ${all.join(" | ")}` : undefined);

  const exporter = agreed([...invoices, ...nfs].map((d) => d.exporter));
  const importer = agreed(invoices.map((d) => d.importer));
  const carrier = agreed(packings.map((d) => d.carrier));
  const origin = agreed(invoices.map((d) => d.origin));
  const dest = agreed(invoices.map((d) => d.destination));
  const inc = agreed(invoices.map((d) => d.incoterm?.toUpperCase()));
  const cur = agreed(invoices.map((d) => d.currency?.toUpperCase()));
  const total = invoices.length && invoices.every((d) => d.total_value != null) ? sum(invoices, "total_value") : null;
  const freight = sum(invoices, "freight_value"), insurance = sum(invoices, "insurance_value");
  const net = total == null ? null : total - (freight ?? 0) - (insurance ?? 0);
  const gross = packings.length && packings.every((d) => d.gross_weight_kg != null) ? sum(packings, "gross_weight_kg") : null;
  const netW = packings.length && packings.every((d) => d.net_weight_kg != null) ? sum(packings, "net_weight_kg") : null;
  const vols = packings.length && packings.every((d) => d.volumes != null) ? sum(packings, "volumes") : null;
  const cbm = packings.length && packings.every((d) => d.cbm != null) ? sum(packings, "cbm") : null;
  const comp = compositionText(packageComposition(packings));
  const ncms = uniq(invoices.flatMap((d) => d.items.map((i) => (i.ncm ? `NCM ${i.ncm} — ${i.description ?? ""}`.trim() : null))));
  const nfRefs = nfs.map(nfOf).filter((r): r is NfRef => !!r);
  const pay = freightPaymentFor(inc.value);
  const money = (v: number | null) => (v == null || !cur.value ? null : `${inc.value ? inc.value + " " : ""}${cur.value} ${n(v)}`);

  const goods = vols != null ? [`${n(vols, 0)} volumes${comp ? ` (${comp})` : ""}`, ...ncms].join("\n") : null;
  const refs = [
    ...uniq(invoices.map((d) => d.doc_number)).map((x) => `Commercial Invoice ${x}`),
    ...uniq(packings.map((d) => d.doc_number)).map((x) => `Packing List ${x}`),
    ...nfRefs.map(nfLabel),
  ];
  const payTxt = pay === "collect" ? "Frete a pagar no destino (Freight Collect)" : pay === "prepaid" ? "Frete pago na origem (Freight Prepaid)" : null;

  return [
    f(1, "Remetente", exporter.value, "Invoice / NF-e", conflict(exporter.all)),
    f(3, "Transportador", carrier.value, "Packing List", conflict(carrier.all)),
    f(4, "Destinatário", importer.value, "Invoice", conflict(importer.all)),
    f(8, "Local e país em que o transportador assume a carga", origin.value, "Invoice", conflict(origin.all)),
    f(9, "Local e país de entrega", dest.value, "Invoice", conflict(dest.all)),
    f(11, "Volumes, mercadorias e NCM", goods, "Packing List / Invoice"),
    f(12, "Peso bruto e líquido (kg)", gross != null && netW != null ? `P.B. ${n(gross, 3)} kg · P.L. ${n(netW, 3)} kg` : null, "Packing List"),
    f(13, "Volume em m³", cbm != null ? `${n(cbm, 3)} m³` : null, "Packing List"),
    f(14, "Valor e moeda", inc.value ? money(total) : null, "Invoice", conflict(cur.all) ?? conflict(inc.all)),
    f(15, "Custos a pagar (frete)", payTxt ? `${payTxt} · valor ${TO_FILL.toLowerCase()} pelo transportador` : null, "Incoterm da Invoice", conflict(inc.all)),
    f(16, "Declaração do valor das mercadorias", money(net) && `${money(net)}${freight || insurance ? ` (total ${n(total)} − frete ${n(freight ?? 0)} − seguro ${n(insurance ?? 0)})` : ""}`, "Invoice", conflict(cur.all)),
    f(17, "Documentos anexos", refs.length ? refs.join(", ") : null, "Invoice / Packing List / NF-e"),
    { campo: 19, nome: "Frete externo", valor: `${TO_FILL}: igual ao trecho internacional do Campo 22`, status: "warn", fonte: "Transportador" },
    { campo: 22, nome: "Declarações e observações (frete)", valor: `${TO_FILL}: trecho nacional (origem → fronteira) + trecho internacional (fronteira → destino), com valores do transportador${inc.value ? `; Incoterm ${inc.value}` : ""}`, status: "warn", fonte: "Transportador" },
  ];
}

export function crtDraftText(fields: CrtDraftField[], title: string): string {
  const rule = "─".repeat(60);
  return [`DRAFT DO CRT — ${title}`, "Gerado a partir de Commercial Invoice, Packing List e NF-e.", "", rule,
    ...fields.flatMap((x) => ["", `CAMPO ${x.campo} — ${x.nome}${x.status === "warn" ? "  [A completar]" : ""}`, ...x.valor.split("\n").map((l) => `  ${l}`)]),
    "", rule].join("\n");
}
