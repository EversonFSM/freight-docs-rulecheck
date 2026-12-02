// Browser-safe reader for CC-e (Carta de Correção Eletrônica, NF-e event 110110).
// Parsed locally from XML: no AI call, nothing stored.
export type CceEvent = {
  eventType: "110110";
  accessKey: string | null;
  nfNumber: string | null;
  nfSeries: string | null;
  sequence: number | null;
  issuedAt: string | null;
  protocol: string | null;
  statusCode: string | null;
  correction: string;
};

const tag = (xml: string, name: string) => {
  const m = xml.match(new RegExp(`<(?:\\w+:)?${name}\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?${name}>`, "i"));
  return m ? decode((m[1] ?? "").trim()) : null;
};
const decode = (s: string) =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, "&");

/** Returns the CC-e event when the XML is an event 110110 (Carta de Correção); null otherwise. */
export function parseCce(xml: string): CceEvent | null {
  const type = tag(xml, "tpEvento");
  if (type !== "110110") return null;
  const correction = (tag(xml, "xCorrecao") ?? "").replace(/\s+/g, " ").trim();
  if (!correction) return null;
  const key = (tag(xml, "chNFe") ?? "").replace(/\D/g, "");
  const accessKey = key.length === 44 ? key : null;
  // Number/series are read from the key positions (série 23-25, nNF 26-34) only for display/linking.
  const nfSeries = accessKey ? String(+accessKey.slice(22, 25)) : null;
  const nfNumber = accessKey ? String(+accessKey.slice(25, 34)) : null;
  const seq = tag(xml, "nSeqEvento");
  // The authorization (retEvento) carries cStat/nProt; take the last occurrence.
  const stats = [...xml.matchAll(/<(?:\w+:)?cStat>(\d+)<\//g)].map((m) => m[1]);
  return {
    eventType: "110110", accessKey, nfNumber, nfSeries,
    sequence: seq && /^\d+$/.test(seq) ? +seq : null,
    issuedAt: tag(xml, "dhEvento"), protocol: tag(xml, "nProt"),
    statusCode: stats.at(-1) ?? null, correction,
  };
}

/** cStat 135/136 = evento registrado e vinculado/não vinculado à NF-e. */
export const cceRegistered = (e: CceEvent) => e.statusCode === "135" || e.statusCode === "136";

/** Builds a CC-e event from an AI-read PDF in the NF slot; null when the file is a regular NF-e. */
export function cceFromExtraction(d: { doc_number: string | null; nfe_series?: string | null; issue_date: string | null; nfe_access_keys: string[]; cce_correction?: string | null; cce_sequence?: number | null; cce_protocol?: string | null }): CceEvent | null {
  const correction = (d.cce_correction ?? "").replace(/\s+/g, " ").trim();
  if (!correction) return null;
  const key = (d.nfe_access_keys[0] ?? "").replace(/\D/g, "");
  const accessKey = key.length === 44 ? key : null;
  const num = (d.doc_number ?? "").replace(/\D/g, "");
  const ser = (d.nfe_series ?? "").replace(/\D/g, "");
  return {
    eventType: "110110", accessKey,
    nfNumber: num ? String(+num) : accessKey ? String(+accessKey.slice(25, 34)) : null,
    nfSeries: ser ? String(+ser) : accessKey ? String(+accessKey.slice(22, 25)) : null,
    sequence: d.cce_sequence ?? null, issuedAt: d.issue_date, protocol: d.cce_protocol ?? null,
    statusCode: null, correction,
  };
}

export type CceCorrection = { field: string; from?: string; value: string };
const FIELDS: [RegExp, string][] = [
  [/peso\s+l[ií]quido/i, "Peso líquido"], [/peso\s+bruto/i, "Peso bruto"],
  [/quantidade\s+de\s+volumes|volumes?|qtde\.?\s*vol/i, "Volumes"], [/esp[ée]cie/i, "Espécie dos volumes"],
  [/placa/i, "Placa do veículo"], [/transportador[a]?/i, "Transportadora"], [/ncm/i, "NCM"],
  [/descri[çc][ãa]o/i, "Descrição do produto"], [/endere[çc]o/i, "Endereço"], [/munic[íi]pio/i, "Município"],
  [/dados\s+adicionais|informa[çc][õo]es\s+complementares/i, "Informações complementares"], [/marca/i, "Marca"], [/numera[çc][ãa]o/i, "Numeração dos volumes"],
];
const fieldOf = (s: string) => FIELDS.find(([re]) => re.test(s))?.[1] ?? null;

/** Identifies corrected fields and their new values from the CC-e text; unlabeled text is not guessed. */
export function cceCorrections(text: string): CceCorrection[] {
  const out: CceCorrection[] = [];
  const t = text.replace(/\s+/g, " ").trim();
  // "Onde se lê: X ... Leia-se: Y" (optionally preceded by the field name).
  const swap = /(?:([^.;:]{2,40}?)\s*[-:–]?\s*)?onde\s+(?:se\s+)?l[êe]\s*:?\s*(.+?)\s*,?\s*leia[\s-]*se\s*:?\s*(.+?)(?=(?:[;.]\s+)?(?:[^.;:]{2,40}?\s*[-:–]?\s*)?onde\s+(?:se\s+)?l[êe]|$)/gi;
  for (const m of t.matchAll(swap)) {
    const value = (m[3] ?? "").replace(/[.;]+$/, "").trim();
    const field = fieldOf(m[1] ?? "") ?? fieldOf(m[2] ?? "") ?? "Campo não identificado";
    if (value) out.push({ field, from: (m[2] ?? "").replace(/[,.;]+$/, "").trim(), value });
  }
  if (out.length) return out;
  // "Campo: valor" segments, or "Campo correto é valor".
  for (const seg of t.split(/;|\s+&\s+|\.\s+|\s+e\s+(?=[a-zà-ú\s]{3,30}(?::|\s+corret))/i)) {
    const m = seg.match(/^\s*([^:]{2,50}?)\s*(?::|\s+corret[oa]s?\s*(?:[ée]|:)?|\s+passa\s+a\s+ser|\s+(?=\d))\s*(.+)$/i);
    const field = m ? fieldOf(m[1] ?? "") : null;
    if (m && field) out.push({ field, value: (m[2] ?? "").replace(/^(?:[ée]|:)\s*/i, "").replace(/[.;]+$/, "").trim() });
  }
  return out;
}

/** Associates the CC-e to an attached NF-e by number + series only. */
export function linkCce(e: CceEvent, nfDocs: { doc_number: string | null; nfe_series?: string | null }[]): { status: "ok" | "warn" | "div"; detail: string } {
  if (!e.nfNumber) return { status: "warn", detail: "Número e série da NF-e corrigida não identificados na CC-e." };
  const n = (s: string | null | undefined) => { const d = (s ?? "").replace(/\D/g, ""); return d ? String(+d) : ""; };
  const hit = nfDocs.find((d) => n(d.doc_number) === e.nfNumber && (!e.nfSeries || n(d.nfe_series) === e.nfSeries));
  const label = `NF ${e.nfNumber}${e.nfSeries ? ` (Série ${e.nfSeries})` : ""}`;
  return hit ? { status: "ok", detail: `Correção aplicada à ${label} anexada.` } : { status: nfDocs.length ? "div" : "warn", detail: `${label} não está entre as NF-e anexadas; anexe a nota corrigida.` };
}

export type CceChange = { field: string; key: "net_weight_kg" | "gross_weight_kg" | "volumes" | "carrier" | "vehicle_plate"; original: string | number | null; corrected: string | number; sequence: number | null };
const KEYS: Record<string, CceChange["key"]> = { "Peso líquido": "net_weight_kg", "Peso bruto": "gross_weight_kg", Volumes: "volumes", Transportadora: "carrier", "Placa do veículo": "vehicle_plate" };
const brNum = (s: string) => { const m = s.match(/\d[\d.,]*/); if (!m) return null; let t = m[0]; if (/,\d{1,3}$/.test(t)) t = t.replace(/\./g, "").replace(",", "."); else if (/\.\d{3}(\.|$)/.test(t)) t = t.replace(/\./g, ""); else t = t.replace(/,/g, ""); const n = Number(t); return Number.isFinite(n) ? n : null; };

/** Applies CC-e corrections (by sequence order) to the linked NF-e; returns a corrected copy and the trace, original kept. */
export function applyCce<T extends { doc_number: string | null; nfe_series?: string | null; net_weight_kg: number | null; gross_weight_kg: number | null; volumes: number | null; carrier: string | null; vehicle_plate: string | null }>(doc: T, events: CceEvent[]): { doc: T; changes: CceChange[] } {
  const out = { ...doc }; const changes: CceChange[] = [];
  const linked = events.filter((e) => linkCce(e, [doc]).status === "ok").sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));
  for (const e of linked) for (const c of cceCorrections(e.correction)) {
    const key = KEYS[c.field]; if (!key) continue;
    const numeric = key !== "carrier" && key !== "vehicle_plate";
    const v = numeric ? brNum(c.value) : c.value.trim();
    if (v === null || v === "") continue;
    changes.push({ field: c.field, key, original: doc[key], corrected: v, sequence: e.sequence });
    (out as Record<string, unknown>)[key] = v;
  }
  return { doc: out, changes };
}
