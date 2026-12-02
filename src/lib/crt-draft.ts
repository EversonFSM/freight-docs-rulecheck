import type { ExtractedDoc } from "./extraction-schema";
import { distinctParties } from "./party-names";
import { nfOf, nfLabel, type NfRef } from "./nfe-link";
import { packageComposition, compositionText } from "./packaging";

/**
 * Draft do CRT a partir da documentação do cliente (Invoice, Packing List, NF-e).
 * Browser-safe e puro. Nunca inventa valores: o que não está nos documentos fica "A preencher".
 */
export type DraftStatus = "ok" | "warn";
export type CrtDraftField = { campo: number; nome: string; valor: string; status: DraftStatus; fonte: string };

export const TO_FILL = "A preencher";
export const TO_CONFIRM = "A Confirmar";

/** Remove menções ao NCM repetidas no fim da descrição (ex.: "- NCM:. 3208.10.10"). */
export function cleanDescription(d: string | null | undefined): string {
  return (d ?? "").replace(/[\s\-–—,;:(]*\bNCM\b[\s:.\-]*[\d.]{4,}\)?[\s.]*$/i, "").trim();
}
const ncmKey = (ncm: string) => ncm.replace(/\D/g, "");
const ncmFmt = (ncm: string) => { const d = ncmKey(ncm); return d.length === 8 ? `${d.slice(0, 4)}.${d.slice(4, 6)}.${d.slice(6)}` : ncm.trim(); };
/** Agrupa itens por NCM: cabeçalho com subtotal de peso líquido e itens subordinados. */
export function groupByNcm(items: ExtractedDoc["items"]): string[] {
  const groups = new Map<string, { label: string; items: ExtractedDoc["items"] }>();
  for (const i of items) {
    const k = i.ncm ? ncmKey(i.ncm) || i.ncm : "";
    const g = groups.get(k) ?? { label: i.ncm ? `NCM ${ncmFmt(i.ncm)}` : "Sem NCM informado", items: [] };
    g.items.push(i); groups.set(k, g);
  }
  return [...groups.values()].flatMap((g) => {
    const w = g.items.every((i) => i.net_weight_kg != null) ? g.items.reduce((a, i) => a + (i.net_weight_kg ?? 0), 0) : null;
    return [`${g.label}${w != null ? ` — P.L. ${n(w, 3)} kg` : ""}`,
      ...g.items.map((i) => `  • ${cleanDescription(i.description) || "Descrição não informada"}${i.net_weight_kg != null ? ` — P.L. ${n(i.net_weight_kg, 3)} kg` : ""}`)];
  });
}
const n = (v: number | null, d = 2) => (v == null ? null : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const sum = (docs: ExtractedDoc[], k: keyof ExtractedDoc) => {
  const vals = docs.map((d) => d[k]).filter((v): v is number => typeof v === "number");
  return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
};
const uniq = (vals: (string | null | undefined)[]) => [...new Set(vals.map((v) => v?.trim()).filter((v): v is string => !!v))];
/** Single agreed value across documents; conflicting values return null with the list. */
const agreedParty = (vals: (string | null | undefined)[]) => {
  const all = distinctParties(vals);
  return { value: all.length === 1 ? all[0]! : null, all };
};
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

  const exporter = agreedParty([...invoices, ...nfs].map((d) => d.exporter));
  const importer = agreedParty(invoices.map((d) => d.importer));
  const carrier = agreedParty(packings.map((d) => d.carrier));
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
  const itemSrc = invoices.some((d) => d.items.length) ? invoices : nfs;
  const ncms = groupByNcm(itemSrc.flatMap((d) => d.items));
  const nfRefs = nfs.map(nfOf).filter((r): r is NfRef => !!r);
  const pay = freightPaymentFor(inc.value);
  const money = (v: number | null) => (v == null || !cur.value ? null : `${inc.value ? inc.value + " " : ""}${cur.value} ${n(v)}`);

  const goods = vols != null ? [`${n(vols, 0)} volumes${comp ? ` (${comp})` : ""}`, ...ncms].join("\n") : null;
  const refs = [
    ...uniq(invoices.map((d) => d.doc_number)).map((x) => `Commercial Invoice ${x}`),
    ...uniq(packings.map((d) => d.doc_number)).map((x) => `Packing List ${x}`),
    ...nfRefs.map(nfLabel),
  ];
  const consignee = agreedParty([...invoices, ...packings, ...nfs].map((d) => d.consignee));
  const notify = agreedParty([...invoices, ...packings, ...nfs].map((d) => d.notify_party));
  const destAny = dest.value ?? agreed(nfs.map((d) => d.destination)).value;
  const originAny = origin.value ?? agreed(packings.map((d) => d.origin)).value;
  const exit = agreed([...invoices, ...packings, ...nfs].map((d) => d.customs_exit)).value;
  const border = agreed([...invoices, ...packings, ...nfs].map((d) => d.customs_border)).value;
  const extFreight = sum(invoices, "freight_external");
  const fcur = agreed(invoices.map((d) => d.freight_currency ?? d.currency)).value;
  const c = (campo: number, nome: string, valor: string, fonte: string, ok = false): CrtDraftField => ({ campo, nome, valor, status: ok ? "ok" : "warn", fonte });
  const payTxt = pay === "collect" ? "Frete a pagar no destino (Freight Collect)" : pay === "prepaid" ? "Frete pago na origem (Freight Prepaid)" : null;

  return [
    f(1, "Remetente", exporter.value, "Invoice / NF-e", conflict(exporter.all)),
    c(2, "Número do CRT", `${TO_CONFIRM} (atribuído pelo transportador no momento da emissão)`, "Transportador"),
    f(3, "Transportador", carrier.value, "Packing List", conflict(carrier.all)),
    f(4, "Destinatário", importer.value, "Invoice", conflict(importer.all)),
    consignee.value ? c(5, "Consignatário", consignee.value, "Documentos do cliente", true)
      : c(5, "Consignatário", `${importer.value ? importer.value + " · " : ""}${TO_CONFIRM} (mesmo do Campo 4 ou À Ordem)`, "Sugestão: Campo 4"),
    notify.value ? c(6, "Notificar a", notify.value, "Documentos do cliente", true)
      : c(6, "Notificar a", `${TO_CONFIRM} (Destinatário ou Despachante Aduaneiro no destino)`, "Sugestão"),
    c(7, "Local e país de emissão", `${originAny ?? TO_CONFIRM} · Data: ${TO_CONFIRM}`, "Origem do embarque"),
    f(8, "Local, país e data em que o transportador assume a carga", originAny, "Invoice / Packing List", conflict(origin.all)),
    c(9, "Local, país e prazo de entrega", `${destAny ?? TO_CONFIRM} · Prazo: ${TO_CONFIRM}`, "Invoice / NF-e"),
    c(10, "Transportadores sucessivos", `Não há (transporte direto) · ${TO_CONFIRM} (preencher somente se houver redespacho)`, "Transportador"),
    f(11, "Volumes, mercadorias e NCM", goods, "Packing List / Invoice"),
    f(12, "Peso bruto e líquido (kg)", gross != null && netW != null ? `P.B. ${n(gross, 3)} kg · P.L. ${n(netW, 3)} kg` : null, "Packing List"),
    f(13, "Volume em m³", cbm != null ? `${n(cbm, 3)} m³` : null, "Packing List"),
    f(14, "Valor e moeda", inc.value ? money(total) : null, "Invoice", conflict(cur.all) ?? conflict(inc.all)),
    f(15, "Custos a pagar (frete)", payTxt ? `${payTxt} · valor ${TO_FILL.toLowerCase()} pelo transportador` : null, "Incoterm da Invoice", conflict(inc.all)),
    f(16, "Declaração do valor das mercadorias", money(net) && `${money(net)}${freight || insurance ? ` (total ${n(total)} − frete ${n(freight ?? 0)} − seguro ${n(insurance ?? 0)})` : ""}`, "Invoice", conflict(cur.all)),
    f(17, "Documentos anexos", refs.length ? refs.join(", ") : null, "Invoice / Packing List / NF-e"),
    exit || border ? c(18, "Formalidades de alfândega", [exit && `Aduana de saída/fronteira: ${exit}`, border && `Aduana de destino: ${border}`].filter(Boolean).join(" · "), "Documentos do cliente", true)
      : c(18, "Formalidades de alfândega", `${TO_CONFIRM} (informar aduana de fronteira e aduana de destino)`, "Transportador"),
    extFreight != null && fcur ? c(19, "Frete externo", `${fcur} ${n(extFreight)}`, "Invoice", true)
      : c(19, "Frete externo", `${TO_CONFIRM} (valor do frete internacional informado pelo transportador; igual ao trecho internacional do Campo 22)`, "Transportador"),
    c(20, "Reembolso contra entrega", `Não aplicável / ${TO_CONFIRM}`, "Transportador"),
    c(21, "Nome e assinatura do remetente", exporter.value ? `${exporter.value} · Assinatura: ${TO_CONFIRM}` : TO_CONFIRM, "Remetente"),
    { campo: 22, nome: "Declarações e observações (frete)", valor: `${TO_FILL}: trecho nacional (origem → fronteira) + trecho internacional (fronteira → destino), com valores do transportador${inc.value ? `; Incoterm ${inc.value}` : ""}`, status: "warn", fonte: "Transportador" },
  ];
}

export function crtDraftText(fields: CrtDraftField[], title: string): string {
  const rule = "─".repeat(60);
  return [`DRAFT DO CRT — ${title}`, "Gerado a partir de Commercial Invoice, Packing List e NF-e.", "", rule,
    ...fields.flatMap((x) => ["", `CAMPO ${x.campo} — ${x.nome}${x.status === "warn" ? "  [A completar]" : ""}`, ...x.valor.split("\n").map((l) => `  ${l}`)]),
    "", rule].join("\n");
}
