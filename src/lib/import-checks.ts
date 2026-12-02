import type { ExtractedDoc } from "./extraction-schema";
import { normalizeCurrency } from "./goods-value";
import { sameParty } from "./party-names";

export type St = "ok" | "warn" | "div";
export type ImportCheck = { status: St; title: string; detail: string; action: string; calculation?: string };

const norm = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const fmt = (v: number | null | undefined, d = 2) => (v == null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const OK = "Nenhuma ação necessária.";

/** Compares two numbers; missing evidence is "warn", never "ok". Tolerance 0.5% (min 0.01). */
export function cmpNum(a: number | null | undefined, b: number | null | undefined): St {
  if (a == null || b == null) return "warn";
  return Math.abs(a - b) <= Math.max(0.01, Math.abs(a) * 0.005) ? "ok" : "div";
}
const cmpText = (a?: string | null, b?: string | null): St => {
  const x = norm(a), y = norm(b);
  if (!x || !y) return "warn";
  return x === y || x.includes(y) || y.includes(x) ? "ok" : "div";
};
const cmpParty = (a?: string | null, b?: string | null): St => { const r = sameParty(a, b); return r === null ? "warn" : r ? "ok" : "div"; };
const plates = (s?: string | null) => new Set((s ?? "").toUpperCase().match(/[A-Z]{2,3}[\s-]?\d[A-Z0-9]\d{2}|[A-Z]{2}\s?\d{3}\s?[A-Z]{2}|[A-Z]{3}\s?\d{3}/g)?.map(norm) ?? []);

function numCheck(title: string, label: string, a: number | null | undefined, b: number | null | undefined, la: string, lb: string, action: string, d = 3): ImportCheck {
  const status = cmpNum(a, b);
  return { status, title, detail: `${la}: ${fmt(a, d)} ${label} · ${lb}: ${fmt(b, d)} ${label}.`, action: status === "ok" ? OK : status === "warn" ? `Confirmar ${title.toLowerCase()} no ${la} e no ${lb}.` : action };
}

/** CRT x MIC/MIC-DTA: the MIC must mirror the CRT it manifests. */
export function crossCrtMic(crt: ExtractedDoc, mic: ExtractedDoc): ImportCheck[] {
  const out: ImportCheck[] = [];
  const crtNo = norm(crt.doc_number);
  const cited = mic.referenced_documents.some((r) => crtNo && norm(r).includes(crtNo));
  out.push({ status: !crtNo ? "warn" : cited ? "ok" : "div", title: "Número do CRT citado no MIC", detail: `CRT ${crt.doc_number ?? "—"} · MIC cita: ${mic.referenced_documents.join(", ") || "—"}.`, action: !crtNo ? "Confirmar o número do CRT." : cited ? OK : `Incluir o CRT ${crt.doc_number} no MIC.` });
  const sc = cmpParty(crt.carrier, mic.carrier);
  out.push({ status: sc, title: "Transportador CRT x MIC", detail: `CRT: ${crt.carrier ?? "—"} · MIC: ${mic.carrier ?? "—"}.`, action: sc === "ok" ? OK : "Uniformizar o transportador no CRT e no MIC." });
  const pc = plates(crt.vehicle_plate), pm = plates(mic.vehicle_plate);
  const sp: St = !pc.size || !pm.size ? "warn" : [...pc].every((p) => pm.has(p)) ? "ok" : "div";
  out.push({ status: sp, title: "Placas do veículo CRT x MIC", detail: `CRT: ${crt.vehicle_plate ?? "—"} · MIC: ${mic.vehicle_plate ?? "—"}.`, action: sp === "ok" ? OK : sp === "warn" ? "Confirmar placas do caminhão e semirreboque no MIC." : "Corrigir as placas para coincidirem nos dois documentos." });
  out.push(numCheck("Peso bruto CRT x MIC", "kg", crt.gross_weight_kg, mic.gross_weight_kg, "CRT", "MIC", "Retificar o peso bruto no CRT (Campo 12) ou no MIC."));
  out.push(numCheck("Volumes CRT x MIC", "vol", crt.volumes, mic.volumes, "CRT", "MIC", "Retificar a quantidade de volumes no CRT (Campo 11) ou no MIC.", 0));
  if (/\bCIP\b/i.test(crt.incoterm ?? "")) {
    const crtCurrency = normalizeCurrency(crt.currency), fobCurrency = normalizeCurrency(mic.currency);
    const compatible = crtCurrency === "USD" && fobCurrency === "USD" && (mic.freight_currency == null || normalizeCurrency(mic.freight_currency) === "USD");
    const complete = mic.total_value != null && mic.freight_value != null && mic.insurance_value != null;
    const expected = compatible && complete ? Math.round(((mic.total_value ?? 0) + (mic.freight_value ?? 0) + (mic.insurance_value ?? 0)) * 100) / 100 : null;
    const difference = expected != null && crt.total_value != null ? Math.round((crt.total_value - expected) * 100) / 100 : null;
    const status = cmpNum(crt.total_value, expected);
    const money = (currency: string | null, value: number | null | undefined) => value == null ? "não identificado" : `${currency ?? "moeda não identificada"} ${fmt(value)}`;
    out.push({ status, title: "Valor da mercadoria CRT x MIC",
      detail: expected == null ? !compatible ? "Campo 14 (CIP): moedas ausentes ou incompatíveis; soma não realizada, sem conversão automática." : "Campo 14 (CIP): faltam valores legíveis nos Campos 27, 28 ou 29 do MIC; ausência não equivale a zero." : `Campo 14 (CIP): ${money(crtCurrency, crt.total_value)} · esperado: USD ${fmt(expected)} · diferença (CRT − esperado): ${money("USD", difference)}.`,
      calculation: `MIC Campo 27 (FOB): ${money(fobCurrency, mic.total_value)} + Campo 28 (frete): ${money(normalizeCurrency(mic.freight_currency) ?? "USD", mic.freight_value)} + Campo 29 (seguro): ${money("USD", mic.insurance_value)} = ${expected == null ? "soma não verificável" : `USD ${fmt(expected)}`} → CRT Campo 14 (CIP): ${money(crtCurrency, crt.total_value)} → diferença (CRT − esperado): ${money("USD", difference)}.`,
      action: status === "ok" ? OK : status === "warn" ? "Confirmar os valores dos Campos 27, 28 e 29 do MIC e a moeda do Campo 14 do CRT; não presumir parcelas ausentes nem converter moedas." : `Conferir as parcelas do MIC e retificar o Campo 14 (CIP) do CRT para USD ${fmt(expected)}.` });
  } else {
    const cur = normalizeCurrency(crt.currency) === normalizeCurrency(mic.currency) || !crt.currency || !mic.currency;
    const sv = cur ? cmpNum(crt.total_value, mic.total_value) : "div";
    out.push({ status: sv, title: "Valor da mercadoria CRT x MIC", detail: `CRT: ${crt.currency ?? ""} ${fmt(crt.total_value)} · MIC: ${mic.currency ?? ""} ${fmt(mic.total_value)}.`, action: sv === "ok" ? OK : sv === "warn" ? "Confirmar o valor no CRT e no MIC." : "Uniformizar valor e moeda no CRT (Campo 14) e no MIC." });
  }
  const sb = cmpText(crt.customs_border ?? crt.customs_exit, mic.customs_border ?? mic.customs_exit);
  out.push({ status: sb, title: "Aduana de fronteira CRT x MIC", detail: `CRT: ${crt.customs_border ?? crt.customs_exit ?? "—"} · MIC: ${mic.customs_border ?? mic.customs_exit ?? "—"}.`, action: sb === "ok" ? OK : "Conferir a aduana de passagem (Campo 18 do CRT) e a do MIC." });
  return out;
}

/** Permiso de Embarque x Commercial Invoices (summed). */
export function crossPermisoInvoice(permiso: ExtractedDoc, invoices: ExtractedDoc[]): ImportCheck[] {
  const out: ImportCheck[] = [];
  const invNos = invoices.map((i) => i.doc_number).filter((x): x is string => !!x);
  const refs = permiso.referenced_documents.map(norm);
  const missing = invNos.filter((no) => !refs.some((r) => r.includes(norm(no))));
  out.push({ status: !invNos.length ? "warn" : missing.length ? "div" : "ok", title: "Faturas citadas no Permiso", detail: missing.length ? `Fatura(s) não citada(s) no Permiso: ${missing.join(", ")}.` : `Permiso cita: ${permiso.referenced_documents.join(", ") || "—"}.`, action: !invNos.length ? "Confirmar o número da fatura." : missing.length ? "Conferir se o Permiso ampara todas as faturas." : OK });
  const invTotal = invoices.length && invoices.every((i) => i.total_value != null) ? invoices.reduce((s, i) => s + (i.total_value ?? 0), 0) : null;
  const curs = new Set(invoices.map((i) => normalizeCurrency(i.currency)).filter(Boolean));
  const pCur = normalizeCurrency(permiso.currency);
  const curOk = !pCur || !curs.size || (curs.size === 1 && curs.has(pCur));
  const sv = curOk ? cmpNum(invTotal, permiso.total_value) : "div";
  out.push({ status: sv, title: "Valor Permiso x Fatura", detail: `Permiso: ${permiso.currency ?? ""} ${fmt(permiso.total_value)} · Fatura(s): ${[...curs].join("/")} ${fmt(invTotal)}.`, action: sv === "ok" ? OK : sv === "warn" ? "Confirmar os valores no Permiso e na fatura." : "Conferir valor e moeda declarados no Permiso." });
  const incs = new Set(invoices.map((i) => norm(i.incoterm)).filter(Boolean));
  const si: St = !permiso.incoterm || !incs.size ? "warn" : incs.size === 1 && incs.has(norm(permiso.incoterm)) ? "ok" : "div";
  out.push({ status: si, title: "Incoterm Permiso x Fatura", detail: `Permiso: ${permiso.incoterm ?? "—"} · Fatura(s): ${invoices.map((i) => i.incoterm).filter(Boolean).join(", ") || "—"}.`, action: si === "ok" ? OK : "Uniformizar o Incoterm." });
  const sx = cmpParty(permiso.exporter, invoices[0]?.exporter);
  out.push({ status: sx, title: "Exportador Permiso x Fatura", detail: `Permiso: ${permiso.exporter ?? "—"} · Fatura: ${invoices[0]?.exporter ?? "—"}.`, action: sx === "ok" ? OK : "Conferir o exportador declarado." });
  const sum = (k: "gross_weight_kg" | "net_weight_kg") => invoices.length && invoices.every((i) => i[k] != null) ? invoices.reduce((s, i) => s + (i[k] ?? 0), 0) : null;
  out.push(numCheck("Peso líquido Permiso x Fatura", "kg", permiso.net_weight_kg, sum("net_weight_kg"), "Permiso", "Fatura", "Conferir o peso líquido do Permiso."));
  return out;
}
