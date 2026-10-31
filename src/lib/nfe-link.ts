import type { ExtractedDoc, FileExtraction } from "./extraction-schema";

// Browser-safe NF-e x DU-E link check by NF-e number and series only (access keys are ignored).
export type NfRef = { number: string; series: string | null };
export type LinkStatus = "ok" | "warn" | "div";

const num = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "").replace(/^0+/, "");
const ser = (v: string | null | undefined) => { const s = num(v); return s || (v && /\d/.test(v) ? "0" : null); };
export const nfLabel = (r: NfRef) => `NF ${r.number}${r.series ? ` (Série ${r.series})` : ""}`;

/** Parses free text such as "NF 123456 série 1", "NF-e nº 000.123.456/001". */
export function parseNfText(text: string): NfRef[] {
  const out: NfRef[] = [];
  // Siscomex "Série/Número" pattern (e.g. 010/000381511): series first, up to 3 digits; number 4-9 digits.
  const sis = /(?<![\d./])(\d{1,3})\s*\/\s*(\d{4,9})(?![\d./])/g;
  for (const m of text.matchAll(sis)) { const n = num(m[2]); if (n) out.push({ number: n, series: ser(m[1] ?? null) }); }
  text = text.replace(sis, " ");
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
  // The structured list is authoritative; free text only fills in when it is empty.
  return explicit.length ? explicit : d.referenced_documents.flatMap(parseNfText);
}

/** No deduplication without both explicit number and series; retain the first occurrence. */
export function deduplicateNfDocs(docs: ExtractedDoc[]) {
  const unique: ExtractedDoc[] = [];
  const groups = new Map<string, { ref: NfRef; indices: number[] }>();
  for (const [index, doc] of docs.entries()) {
    const ref = nfOf(doc);
    if (!ref || ref.series == null) { unique.push(doc); continue; }
    const key = `${ref.number}/${ref.series}`;
    const group = groups.get(key);
    if (group) { group.indices.push(index); continue; }
    groups.set(key, { ref, indices: [index] });
    unique.push(doc);
  }
  const duplicates = [...groups.values()].filter((g) => g.indices.length > 1);
  return { unique, duplicates, excluded: docs.length - unique.length };
}

export function reconcileNfDuplicates(extractions: FileExtraction[]) {
  const files = extractions.filter((e) => e.docType === "nf" && !e.cce);
  const result = deduplicateNfDocs(files.map((e) => e.data));
  const duplicates = result.duplicates.map((g) => ({ ...g, files: g.indices.map((index) => files[index]?.fileName ?? "Arquivo não identificado") }));
  return { ...result, duplicates, status: duplicates.length ? "warn" as const : "ok" as const,
    detail: duplicates.map((g) => `${nfLabel(g.ref)}: ${g.indices.length} ocorrências (${g.files.join("; ")}).`).join(" "),
    action: "Repetições desconsideradas na contagem, no vínculo e nos valores; mantida a primeira ocorrência de cada NF-e. Conferir os arquivos repetidos; não retificar a DU-E apenas por duplicidade de anexo." };
}

export type NfLink = { status: LinkStatus; found: NfRef[]; missing: NfRef[]; detail: string };

export function reconcileNfLink(nfDocs: ExtractedDoc[], dueDocs: ExtractedDoc[]): NfLink {
  const nfs = deduplicateNfDocs(nfDocs).unique.map(nfOf).filter((r): r is NfRef => !!r);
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

export type NfAttachmentCounts = { nf: number; due: number };
export type NfQuantityCheck = { status: LinkStatus; attached: number; listed: number | null; difference: number | null; detail: string; action: string };

/** Independent of identity matching: count NF attachments (not CC-e) and distinct DU-E references. */
export function reconcileNfQuantity(extractions: import("./extraction-schema").FileExtraction[], submitted?: NfAttachmentCounts): NfQuantityCheck {
  const nfFiles = extractions.filter((e) => e.docType === "nf");
  const nfDocs = nfFiles.filter((e) => !e.cce);
  const dues = extractions.filter((e) => e.docType === "due" && !e.cce);
  const rawAttached = (submitted?.nf ?? nfFiles.length) - nfFiles.filter((e) => e.cce).length;
  const duplicates = reconcileNfDuplicates(extractions);
  const attached = rawAttached - duplicates.excluded;
  const refs = dues.flatMap((e) => dueRefs(e.data));
  // The same NF can occur in several DU-E items and in structured fields plus free text.
  const unique = new Set(refs.filter((r) => r.series != null || !refs.some((other) => other.number === r.number && other.series != null)).map((r) => `${r.number}/${r.series ?? "?"}`));
  const listed = refs.length ? unique.size : null;
  const incomplete = nfDocs.length !== rawAttached || dues.length !== (submitted?.due ?? dues.length);
  const difference = listed == null || incomplete ? null : attached - listed;
  const status: LinkStatus = incomplete || !dues.length || !attached || listed == null ? "warn" : difference === 0 ? "ok" : "div";
  const counts = `${attached} NF-e anexada(s)${duplicates.excluded ? `, sem contar ${duplicates.excluded} repetição(ões)` : ""} · ${listed == null ? "quantidade de NF-e listadas na DU-E não identificada" : `${listed} NF-e distinta(s) listada(s) na DU-E`}.`;
  const detail = `${counts} ${incomplete ? "Conferência incompleta: há arquivos não processados; a quantidade ainda não pode ser validada." : !dues.length ? "DU-E não enviada." : !attached ? "Nenhuma NF-e anexada para conferir." : listed == null ? "Confirmar a relação de NF-e na DU-E; ausência de referências legíveis não significa zero notas." : difference === 0 ? "Quantidades iguais; o vínculo por número e série é conferido separadamente." : `Diferença: ${Math.abs(difference ?? 0)} NF-e ${attached > listed ? "a mais nos anexos" : "a mais na DU-E"}.`}`;
  const action = status === "ok" ? "Nenhuma ação necessária na quantidade; conferir também o vínculo por número e série." : status === "div" ? "Conferir a relação de NF-e na DU-E e os anexos, incluindo notas faltantes ou removendo anexos duplicados antes de retificar." : "Enviar as NF-e e a DU-E com a relação completa e concluir o processamento dos arquivos.";
  return { status, attached, listed, difference, detail, action };
}
