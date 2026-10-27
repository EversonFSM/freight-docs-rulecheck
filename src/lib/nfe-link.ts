import type { ExtractedDoc } from "./extraction-schema";

// Browser-safe NF-e x DU-E link check by NF-e number and series only (access keys are ignored).
export type NfRef = { number: string; series: string | null };
export type LinkStatus = "ok" | "warn" | "div";

const num = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "").replace(/^0+/, "");
const ser = (v: string | null | undefined) => { const s = num(v); return s || (v && /\d/.test(v) ? "0" : null); };
export const nfLabel = (r: NfRef) => `NF ${r.number}${r.series ? ` (Série ${r.series})` : ""}`;

/** Parses free text such as "NF 123456 série 1", "NF-e nº 000.123.456/001". */
export function parseNfText(text: string): NfRef[] {
  const out: NfRef[] = [];
  const re = /\bn\.?\s*f\.?(?:-?e)?\b[^\d]{0,12}([\d.]{1,15})(?:\s*(?:\/|-|s[eé]rie|serie|s\.)\s*(?:n[ºo°.]?\s*)?(\d{1,3}))?/gi;
  for (const m of text.matchAll(re)) {
    const n = num(m[1]);
    if (n && n.length <= 9) out.push({ number: n, series: ser(m[2] ?? null) });
  }
  return out;
}

export function nfOf(d: ExtractedDoc): NfRef | null {
  const n = num(d.doc_number);
  return n && n.length <= 9 ? { number: n, series: ser(d.nfe_series ?? null) } : null;
}

export function dueRefs(d: ExtractedDoc): NfRef[] {
  const explicit = (d.nfe_refs ?? []).map((r) => ({ number: num(r.number), series: ser(r.series) })).filter((r) => r.number && r.number.length <= 9);
  return [...explicit, ...d.referenced_documents.flatMap(parseNfText)];
}

export type NfLink = { status: LinkStatus; found: NfRef[]; missing: NfRef[]; detail: string };

export function reconcileNfLink(nfDocs: ExtractedDoc[], dueDocs: ExtractedDoc[]): NfLink {
  const nfs = nfDocs.map(nfOf).filter((r): r is NfRef => !!r);
  const refs = dueDocs.flatMap(dueRefs);
  if (!nfDocs.length || !dueDocs.length) return { status: "warn", found: [], missing: [], detail: "NF-e ou DU-E não enviada." };
  if (!nfs.length) return { status: "warn", found: [], missing: [], detail: "Número da NF-e não identificado nas notas enviadas." };
  if (!refs.length) return { status: "warn", found: [], missing: nfs, detail: "Nenhuma NF-e referenciada identificada na DU-E." };
  const found: NfRef[] = [], missing: NfRef[] = [];
  for (const nf of nfs) {
    const hit = refs.some((r) => r.number === nf.number && (!nf.series || !r.series || r.series === nf.series));
    (hit ? found : missing).push(nf);
  }
  const status: LinkStatus = missing.length ? "div" : "ok";
  const detail = [found.length && `Vinculadas na DU-E: ${found.map(nfLabel).join(", ")}.`, missing.length && `Não constam na DU-E: ${missing.map(nfLabel).join(", ")}.`].filter(Boolean).join(" ");
  return { status, found, missing, detail };
}
