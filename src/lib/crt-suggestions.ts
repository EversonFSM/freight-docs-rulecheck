import type { ExtractedDoc, FileExtraction } from "./extraction-schema";
import { cleanDescription } from "./crt-draft";
import { compositionText, packageComposition } from "./packaging";
import { distinctParties } from "./party-names";
import { checkCampo14, normalizeCurrency, reconcileGoodsValue } from "./goods-value";

export type FieldSuggestion = { value: string; note: string };
const fmt = (v: number, digits = 2) => v.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const key = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const unique = (values: (string | null | undefined)[]) => [...new Map(values.filter((v): v is string => !!v?.trim()).map((v) => [key(v), v.trim()])).values()];
const total = (docs: ExtractedDoc[], field: keyof ExtractedDoc) => docs.length && docs.every((d) => typeof d[field] === "number") ? docs.reduce((sum, d) => sum + Number(d[field]), 0) : null;

/** Only explicit declarations; absence in a sibling document does not erase usable evidence. */
export function hazardSuggestion(extractions: FileExtraction[]): FieldSuggestion {
  const declarations = extractions.filter((e) => !e.cce).flatMap(({ data }) => [data, ...data.items]);
  const pairs = new Map<string, Set<string>>();
  let incomplete = false;
  for (const d of declarations) {
    const un = (d.un_number ?? "").trim().replace(/^(UN|ONU)\s*[:.-]?\s*/i, "");
    const risk = (d.risk_class ?? "").trim().replace(/^(classe|class)\s*[:.-]?\s*/i, "").replace(",", ".");
    if (!un && !risk) continue;
    if (!/^\d{4}$/.test(un)) { incomplete = true; continue; }
    const classes = pairs.get(un) ?? new Set<string>();
    if (/^[1-9](\.[1-6])?$/.test(risk)) classes.add(risk);
    else incomplete = true;
    pairs.set(un, classes);
  }
  const conflict = [...pairs.values()].some((classes) => classes.size > 1);
  const value = [...pairs].map(([un, classes]) => `ONU ${un}${classes.size === 1 ? ` · Classe de Risco ${[...classes][0]}` : ""}`).join("; ");
  return { value, note: [conflict && "Classes de risco conflitantes: confirmar a classe correta antes de inserir no CRT.", incomplete && "Declaração incompleta ou classe inválida: confirmar o dado faltante, sem inferir.", !pairs.size && "Confirmar Número da ONU e Classe de Risco na documentação do produto; ausência não comprova carga não perigosa."].filter(Boolean).join(" ") };
}

export type CrtHazardComparison = { value: string; note: string; status: "ok" | "warn" | "div"; hasCrt: boolean };
const hazardPairs = (e: FileExtraction) => {
  const items = e.data.items.filter((i) => i.un_number || i.risk_class);
  return (items.length ? items : [e.data]).map((d) => ({
    un: (d.un_number ?? "").trim().replace(/^(UN|ONU)\s*[:.-]?\s*/i, ""),
    risk: (d.risk_class ?? "").trim().replace(/^(classe|class)\s*[:.-]?\s*/i, "").replace(",", "."),
  })).filter((p) => /^\d{4}$/.test(p.un));
};
const docLabel = (e: FileExtraction) => e.data.doc_number?.trim() || e.fileName;
const listNfs = (nums: string[]) => {
  const sorted = [...new Set(nums)].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
  return sorted.length > 2 && sorted.every((n) => /^\d+$/.test(n)) ? `${sorted[0]} a ${sorted[sorted.length - 1]}` : sorted.join(", ");
};
const joinNfs = (nums: string[]) => nums.length > 1 ? `${nums.slice(0, -1).join(", ")} e ${nums[nums.length - 1]}` : nums[0] ?? "";

/** Campo 11: each CRT ONU against NF-e/Invoices. CRT-only ONUs stay out of the suggestion ("A confirmar"); NF-only ONUs are divergent and suggested. */
export function compareCrtHazards(extractions: FileExtraction[]): CrtHazardComparison {
  const base = extractions.filter((e) => !e.cce);
  const crt = base.filter((e) => e.docType === "crt");
  const sources = base.filter((e) => e.docType === "nf" || e.docType === "invoice");
  const crtMap = new Map<string, string>(), srcMap = new Map<string, { risk: Set<string>; docs: string[] }>();
  for (const e of crt) for (const p of hazardPairs(e)) if (!crtMap.get(p.un)) crtMap.set(p.un, p.risk);
  for (const e of sources) for (const p of hazardPairs(e)) {
    const r = srcMap.get(p.un) ?? { risk: new Set<string>(), docs: [] };
    if (p.risk) r.risk.add(p.risk);
    if (!r.docs.includes(docLabel(e))) r.docs.push(docLabel(e));
    srcMap.set(p.un, r);
  }
  const allNfs = listNfs(sources.filter((e) => e.docType === "nf").map(docLabel));
  const isNf = (d: string) => sources.some((e) => e.docType === "nf" && docLabel(e) === d);
  const kind = (docs: string[]) => docs.every(isNf) ? (docs.length > 1 ? "nas NF-e" : "na NF-e") : "nos documentos";
  const cls = (r: string | undefined) => r ? ` · Classe ${r}` : "";
  const values: string[] = [], notes: string[] = [];
  let status: CrtHazardComparison["status"] = "ok";
  for (const [un, risk] of crtMap) {
    const src = srcMap.get(un);
    if (src) {
      const srcRisk = [...src.risk];
      values.push(`ONU ${un}${cls(risk || srcRisk[0])} — consta no CRT e ${kind(src.docs)} ${joinNfs(src.docs)}`);
      if (risk && srcRisk.length && srcRisk.some((r) => r !== risk)) { status = "div"; notes.push(`ONU ${un}: classe ${risk} no CRT e ${srcRisk.join(" / ")} ${kind(src.docs)} ${joinNfs(src.docs)}. Confirmar a classe correta.`); }
    } else notes.push(`A confirmar — ONU ${un}${cls(risk)}: declarada no Campo 11 do CRT, mas não consta em nenhuma ${allNfs ? `NF-e anexada (${allNfs})` : "NF-e/fatura anexada"}. Confirmar na FISPQ/fatura antes de manter no CRT.`);
  }
  for (const [un, src] of srcMap) if (!crtMap.has(un)) {
    status = "div";
    const r = [...src.risk];
    values.push(`ONU ${un}${cls(r.length === 1 ? r[0] : undefined)} — consta ${kind(src.docs)} ${joinNfs(src.docs)}`);
    notes.push(`ONU ${un}${cls(r.length === 1 ? r[0] : undefined)}: consta ${kind(src.docs)} ${joinNfs(src.docs)}, mas não está declarada no Campo 11 do CRT.`);
  }
  return { value: values.join("\n"), note: notes.join(" "), status, hasCrt: crt.length > 0 };
}

/** Copy-ready values shared by coverage, rectification and draft; instructions live in note only. */
export function buildCrtSuggestions({ crt, invoices, packings, nfs, extractions }: { crt: ExtractedDoc | null; invoices: ExtractedDoc[]; packings: ExtractedDoc[]; nfs: ExtractedDoc[]; extractions: FileExtraction[] }): Record<number, FieldSuggestion> {
  const result: Record<number, FieldSuggestion> = {};
  const docs = [...invoices, ...packings, ...nfs];
  const put = (campo: number, value: string | null, note = "") => { result[campo] = { value: value || "—", note: note || (!value ? `Dado não localizado: confirmar a informação do Campo ${campo} antes de preencher.` : "") }; };
  const agreed = (campo: number, values: (string | null | undefined)[], fallback?: string | null) => {
    // Partes: mesma empresa (CNPJ ou nome com abreviações) conta uma vez, com o nome mais completo.
    const choices = [1, 3, 4, 5, 6].includes(campo) ? distinctParties(values) : unique(values);
    put(campo, choices.length === 1 ? choices[0] ?? null : choices.length ? null : fallback ?? null, choices.length > 1 ? `Dados conflitantes nos documentos: ${choices.join(" / ")}. Confirmar qual deve constar no CRT.` : "");
  };
  const direct: [number, keyof ExtractedDoc][] = [[1,"exporter"],[2,"doc_number"],[3,"carrier"],[4,"importer"],[5,"consignee"],[6,"notify_party"],[7,"issue_place"],[8,"pickup_place_date"],[9,"delivery_place_deadline"],[10,"successive_carriers"],[21,"sender_signature"],[23,"carrier_signature"],[24,"consignee_signature"]];
  for (const [campo, field] of direct) {
    // Invoice dates/numbers/signatures are not CRT dates/numbers/signatures.
    const sources = campo === 1 ? [...invoices, ...nfs] : campo === 4 ? invoices : [2,7,21,23,24].includes(campo) ? [] : docs;
    agreed(campo, sources.map((d) => typeof d[field] === "string" ? String(d[field]) : null), typeof crt?.[field] === "string" ? String(crt[field]) : null);
  }
  const volumes = total(packings, "volumes");
  const composition = packageComposition(packings);
  const packaging = Object.keys(composition).length ? compositionText(composition) : unique(packings.map((d) => d.packaging_description)).join("; ");
  const itemDocs = invoices.some((d) => d.items.length) ? invoices : nfs.some((d) => d.items.length) ? nfs : packings;
  const itemLines = unique(itemDocs.flatMap((d) => d.items.map((item) => [item.ncm && `NCM ${item.ncm}`, cleanDescription(item.description)].filter(Boolean).join(" — "))));
  const cmp = compareCrtHazards(extractions);
  const hazard = cmp.hasCrt && (cmp.value || cmp.note) ? cmp : hazardSuggestion(extractions);
  put(11, [volumes != null ? `${fmt(volumes, 0)} volumes${packaging ? ` (${packaging})` : ""}` : packaging, ...itemLines, hazard.value].filter(Boolean).join("\n"), hazard.note);
  const gross = total(packings, "gross_weight_kg"), net = total(packings, "net_weight_kg"), cbm = total(packings, "cbm");
  put(12, [gross != null && `P.B. ${fmt(gross, 3)} kg`, net != null && `P.L. ${fmt(net, 3)} kg`].filter(Boolean).join(" · "), gross == null || net == null ? "Confirmar os pesos ausentes nos Packing Lists; o texto contém apenas os pesos extraídos." : "");
  put(13, cbm != null ? `${fmt(cbm, 5)} m³` : null);
  const money = (v: number | null | undefined, currency: string | null | undefined) => v != null && normalizeCurrency(currency) ? `${normalizeCurrency(currency)} ${fmt(v)}` : null;
  const value = total(invoices, "total_value");
  const currencies = unique(invoices.map((d) => normalizeCurrency(d.currency)));
  const incoterms = unique(invoices.map((d) => d.incoterm));
  const monetaryConflict = currencies.length > 1 || incoterms.length > 1;
  const inc = incoterms.length === 1 ? incoterms[0] : null;
  const cur = currencies.length === 1 ? currencies[0] : null;
  const totalMoney = money(value, cur);
  const freight = total(invoices, "freight_value"), insurance = total(invoices, "insurance_value");
  // FCA/FOB no Campo 14 é compatível com Invoice CIP quando o valor = total − frete − seguro.
  const c14 = !monetaryConflict && crt ? checkCampo14({ invoiceTotal: value, invoiceFreight: freight, invoiceInsurance: insurance, campo14: crt.total_value ?? null, campo14Incoterm: crt.incoterm ?? null }) : null;
  const c14Value = c14?.net ? [crt?.incoterm?.toUpperCase().trim(), money(c14.expected, cur)].filter(Boolean).join(" ") : [inc, totalMoney].filter(Boolean).join(" ");
  put(14, monetaryConflict || !totalMoney ? null : c14Value, monetaryConflict ? "Moedas ou Incoterms conflitantes nas Invoices: confirmar antes de preencher." : "");
  const deductions = invoices.reduce((s, d) => s + (d.freight_value ?? 0) + (d.insurance_value ?? 0), 0);
  const expected16 = crt?.goods_value_declared != null ? reconcileGoodsValue({ invoiceTotal: value, invoiceFreight: freight ?? invoices.reduce((s, d) => s + (d.freight_value ?? 0), 0), invoiceInsurance: insurance ?? invoices.reduce((s, d) => s + (d.insurance_value ?? 0), 0), invoiceIncoterm: inc ?? null, campo14: crt.total_value, campo16: crt.goods_value_declared, campo16Incoterm: crt.goods_value_incoterm ?? null, currency: cur ?? "" }).expected : value == null ? null : value - deductions;
  const netMoney = money(expected16, cur);
  put(16, monetaryConflict || !netMoney ? null : [crt?.goods_value_incoterm ?? inc, netMoney].filter(Boolean).join(" "), monetaryConflict ? "Moedas ou Incoterms conflitantes nas Invoices: confirmar antes de preencher." : "");
  put(15, [crt?.freight_payment === "collect" ? "Freight Collect" : crt?.freight_payment === "prepaid" ? "Freight Prepaid" : "", money(crt?.freight_total, crt?.freight_currency)].filter(Boolean).join(" · "));
  put(17, unique([...(crt?.referenced_documents ?? []), ...invoices.map((d) => d.doc_number)]).join(", "));
  const exits = unique(docs.map((d) => d.customs_exit)), borders = unique(docs.map((d) => d.customs_border));
  put(18, exits.length > 1 || borders.length > 1 ? null : unique([exits[0] ?? crt?.customs_exit, borders[0] ?? crt?.customs_border]).join(" / "), exits.length > 1 || borders.length > 1 ? "Aduanas conflitantes nos documentos: confirmar o ponto correto." : "");
  put(19, money(crt?.freight_external, crt?.freight_currency));
  put(20, crt?.cod_value != null ? fmt(crt.cod_value) : null);
  put(22, [...(crt?.freight_legs ?? []).map((leg) => [leg.description, money(leg.value, crt?.freight_currency)].filter(Boolean).join(": ")), crt?.itinerary].filter(Boolean).join("\n"), crt?.freight_legs.some((leg) => leg.value == null) ? "Confirmar valores dos trechos incompletos com o transportador; nenhum valor foi estimado." : "");
  return result;
}