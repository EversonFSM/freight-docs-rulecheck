import type { ExtractedDoc } from "./extraction-schema";

// Browser-safe comparison of package species (espécie de embalagem) between Packing Lists and CRT Campo 11.
export type PackageKind = "pallet" | "ibc" | "drum" | "box" | "bag" | "bale" | "crate" | "rack" | "parcel" | "skid" | "can" | "bucket" | "other";
export type PackStatus = "ok" | "warn" | "div";
type Composition = Partial<Record<PackageKind, number>>;
export const KIND_LABEL: Record<PackageKind, string> = {
  pallet: "pallets", ibc: "IBCs/contêineres", drum: "tambores", box: "caixas", bag: "sacos/big bags", bale: "fardos", crate: "engradados",
  rack: "racks", parcel: "pacotes", skid: "skids", can: "latas", bucket: "baldes", other: "outros volumes",
};
const PATTERNS: [PackageKind, RegExp][] = [
  ["ibc", /\b(ibcs?|contentores?|containers?\s*ibc|conteineres?|cont[eê]iner(es)?|tot(e|es)\b|tanques?\s*intermedi)/],
  ["drum", /\b(tambor(es)?|tambores|drums?|bombonas?|barri[ls]|tonel|tonéis|tambo)/],
  ["box", /\b(caixas?|cajas?|boxes|box|cartons?|cx\.?|ctns?)\b/],
  ["bag", /\b(sacos?|sacas?|bags?|big\s*bags?|bolsas?)\b/],
  ["bale", /\b(fardos?|bales?)\b/],
  ["crate", /\b(engradados?|crates?|jaulas?)\b/],
  ["rack", /\b(racks?|estantes?)\b/],
  ["parcel", /\b(pacotes?|paquetes?|parcels?)\b/],
  ["skid", /\b(skids?|patins?)\b/],
  ["can", /\b(latas?|cans?)\b/],
  ["bucket", /\b(baldes?|buckets?|pails?)\b/],
  ["pallet", /\b(pallets?|paletes?|paletas?|plt?s?\.?)\b/],
];
const clean = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const LOOSE = /\b(solt[ao]s?|suelt[ao]s?|loose|avuls[ao]s?|sem\s+pallet|sin\s+pallet)\b/;
const CONTENT = /\b(que\s+dicen\s+contener|contendo|containing|conteniendo|contiene|contienen|contem)\b/;
const GENERIC = /^(volumes?|vol|bultos?|embalage(m|ns)|unidades?|packages?|pkgs?)\b/;

type Entry = { kind: PackageKind; quantity: number; loose: boolean; index: number };
type Analysis = { outer: Composition; content: Composition; raw: Composition; indeterminate: boolean };

export function classifyPackage(text: string | null | undefined): PackageKind {
  const t = clean(text ?? "");
  for (const [kind, re] of PATTERNS) if (re.test(t)) return kind;
  return "other";
}

function parsePackageEntries(text: string | null | undefined): Entry[] {
  const t = clean(text ?? "");
  const re = /(\d+(?:[.,]\d+)?)\s*(?:\(\w+\)\s*)?([a-z]+(?:\s+[a-z]+)?)/g;
  const matches = [...t.matchAll(re)];
  const out: Entry[] = [];
  for (const [i, m] of matches.entries()) {
    const word = m[2] ?? "", kind = classifyPackage(word);
    if (kind === "other" && !GENERIC.test(word)) continue;
    const start = m.index ?? 0, end = matches[i + 1]?.index ?? t.length;
    out.push({ kind, quantity: Number((m[1] ?? "0").replace(",", ".")), loose: LOOSE.test(t.slice(start, end)), index: start });
  }
  return out;
}

/** Quantities per kind declared in free text, e.g. "18 pallets de madeira e 6 IBCs". */
export function parsePackageText(text: string | null | undefined): Partial<Record<PackageKind, number>> {
  const out: Composition = {};
  for (const e of parsePackageEntries(text)) out[e.kind] = (out[e.kind] ?? 0) + e.quantity;
  const t = clean(text ?? "");
  for (const [kind, p] of PATTERNS) if (out[kind] == null && p.test(t)) out[kind] = NaN; // mentioned without count
  return out;
}

export function packageComposition(docs: ExtractedDoc[]) {
  const out: Composition = {};
  for (const d of docs) {
    const listed = (d.packages ?? []).filter((p) => p.kind || p.description);
    const part: Composition = {};
    if (listed.length) for (const p of listed) {
      const kind = classifyPackage(`${p.kind ?? ""} ${p.description ?? ""}`);
      part[kind] = (part[kind] ?? 0) + (p.quantity ?? NaN);
    } else Object.assign(part, parsePackageText(d.packaging_description));
    for (const [k, v] of Object.entries(part) as [PackageKind, number][]) out[k] = out[k] == null ? v : out[k]! + v;
  }
  return out;
}

export const compositionText = (c: Composition) =>
  Object.entries(c).map(([k, v]) => `${Number.isFinite(v) ? v : "?"} ${KIND_LABEL[k as PackageKind]}`).join(" e ") || "espécie não informada";

const sumEntries = (entries: Entry[]) => entries.length && entries.every((e) => Number.isFinite(e.quantity)) ? entries.reduce((s, e) => s + e.quantity, 0) : null;
const compositionOf = (entries: Entry[]) => {
  const out: Composition = {};
  for (const e of entries) out[e.kind] = (out[e.kind] ?? 0) + e.quantity;
  return out;
};
const listedEntries = (d: ExtractedDoc): Entry[] => (d.packages ?? []).filter((p) => p.kind || p.description).map((p, index) => ({
  kind: classifyPackage(`${p.kind ?? ""} ${p.description ?? ""}`), quantity: p.quantity ?? NaN,
  loose: LOOSE.test(clean(p.description ?? "")), index,
}));
const remainingEntries = (base: Entry[], outer: Entry[]) => {
  const remaining = [...base];
  for (const o of outer) {
    const i = remaining.findIndex((e) => e.kind === o.kind && e.quantity === o.quantity);
    if (i >= 0) remaining.splice(i, 1);
  }
  return remaining;
};
const totalMarker = (text: string) => {
  const matches = [...text.matchAll(/\b(?:embalaje|embalagem|packing)\b\s*(?:\/\s*(?:packing|embalaje)\b)?\s*[:=-]\s*/g)];
  const m = matches[matches.length - 1];
  return m ? { start: m.index ?? 0, end: (m.index ?? 0) + m[0].length } : null;
};

/** The document, not a fixed species list, decides what is an external volume and what is its contents. */
function analyzeDocument(d: ExtractedDoc): Analysis {
  const text = clean(d.packaging_description ?? ""), textEntries = parsePackageEntries(text), listed = listedEntries(d);
  const entries = listed.length ? listed : textEntries, raw = packageComposition([d]);
  if (!entries.length) return { outer: {}, content: {}, raw, indeterminate: false };
  const marker = totalMarker(text), contentAt = text.search(CONTENT);
  let outer: Entry[] = [], content: Entry[] = [], indeterminate = false;
  if (contentAt >= 0 && textEntries.length) {
    outer = textEntries.filter((e) => e.index < contentAt);
    content = textEntries.filter((e) => e.index > contentAt);
  } else if (marker) {
    const declaredOuter = parsePackageEntries(text.slice(marker.end));
    const beforeTotal = textEntries.filter((e) => e.index < marker.start);
    const base = listed.length ? listed : beforeTotal.length ? beforeTotal : textEntries;
    if (declaredOuter.length) {
      outer = declaredOuter;
      content = remainingEntries(base, declaredOuter);
    }
  } else if (listed.length && textEntries.length && d.volumes != null && sumEntries(textEntries) === d.volumes && sumEntries(listed) !== d.volumes) {
    // A short "Embalaje/Packing" summary can be extracted separately from the detailed package rows.
    outer = textEntries;
    content = remainingEntries(listed, textEntries);
  }
  if (!outer.length) {
    if (entries.some((e) => e.loose)) {
      outer = entries.filter((e, i) => i === 0 || e.loose);
      content = entries.filter((e, i) => i !== 0 && !e.loose);
    } else if (d.volumes != null && entries.length > 1) {
      let sum = 0, prefix = 0;
      for (const e of entries) {
        if (!Number.isFinite(e.quantity)) break;
        sum += e.quantity; prefix += 1;
        if (sum === d.volumes) break;
        if (sum > d.volumes) break;
      }
      outer = entries.slice(0, prefix || 1);
      content = entries.slice(outer.length);
      indeterminate = sum !== d.volumes;
    } else {
      // Without a total, the outermost package in the row is the volume; other species remain uncertain.
      outer = entries.slice(0, 1);
      content = entries.slice(1);
      indeterminate = entries.length > 1;
    }
  }
  return { outer: compositionOf(outer), content: compositionOf(content), raw, indeterminate };
}

const merge = (target: Composition, source: Composition) => {
  for (const [k, v] of Object.entries(source) as [PackageKind, number][]) target[k] = target[k] == null ? v : target[k]! + v;
};
const analyzeDocs = (docs: ExtractedDoc[]): Analysis => {
  const out: Analysis = { outer: {}, content: {}, raw: {}, indeterminate: false };
  for (const d of docs) {
    const a = analyzeDocument(d);
    merge(out.outer, a.outer); merge(out.content, a.content); merge(out.raw, a.raw);
    out.indeterminate ||= a.indeterminate;
  }
  return out;
};
const textOf = (a: Analysis) => {
  if (a.indeterminate) return compositionText(a.raw);
  const outer = Object.keys(a.outer).length ? compositionText(a.outer) : "", content = Object.keys(a.content).length ? compositionText(a.content) : "";
  return [outer, content && `contendo ${content}`].filter(Boolean).join(" ") || "espécie não informada";
};
const sameComposition = (a: Composition, b: Composition) => {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])] as PackageKind[];
  return keys.every((k) => a[k] === b[k] || (Number.isNaN(a[k]) && Number.isNaN(b[k])));
};
const specificKinds = (c: Composition) => (Object.keys(c) as PackageKind[]).filter((k) => k !== "other");

export function reconcilePackaging(packing: ExtractedDoc[], crt: ExtractedDoc | null) {
  const plA = analyzeDocs(packing), crA = crt ? analyzeDocs([crt]) : { outer: {}, content: {}, raw: {}, indeterminate: false };
  const pl = plA.raw, cr = crA.raw, plText = textOf(plA), crText = crt ? textOf(crA) : compositionText({});
  const plKinds = specificKinds(plA.outer), crKinds = specificKinds(crA.outer);
  const allOuter = [...new Set([...plKinds, ...crKinds])];
  const genericCrt = !crKinds.length && Number.isFinite(crA.outer.other);
  const outerDiff = genericCrt ? [] : allOuter.filter((k) => plA.outer[k] == null || crA.outer[k] == null || (Number.isFinite(plA.outer[k]) && Number.isFinite(crA.outer[k]) && plA.outer[k] !== crA.outer[k]));
  const contentDiff = specificKinds(plA.content).filter((k) => crA.content[k] != null && Number.isFinite(plA.content[k]) && Number.isFinite(crA.content[k]) && plA.content[k] !== crA.content[k]);
  const contentOmitted = specificKinds(plA.content).filter((k) => crA.content[k] == null && crA.outer[k] == null);
  const unknownQuantities = [...allOuter, ...specificKinds(plA.content)].some((k) => !Number.isFinite(plA.outer[k] ?? plA.content[k] ?? NaN) || (crA.outer[k] != null && !Number.isFinite(crA.outer[k])));
  const hasPl = Object.keys(plA.raw).length > 0, hasCrt = Object.keys(crA.raw).length > 0;
  const sameRaw = sameComposition(plA.raw, crA.raw);
  let status: PackStatus = "ok", detail: string, note = "";
  if (!hasPl || !hasCrt || (!plKinds.length && !Number.isFinite(plA.outer.other)) || (!crKinds.length && !genericCrt)) {
    status = "warn";
    detail = `Espécie de embalagem não identificada ${!hasPl ? "no Packing List" : "no Campo 11 do CRT"}; conferir manualmente (PL: ${plText} · CRT: ${crText}).`;
  } else if (outerDiff.length) {
    status = "div";
    detail = `Divergência nos volumes externos: o Packing List indica ${plText}, enquanto o Campo 11 do CRT declara ${crText}. Volumes externos ou unidades soltas precisam constar com quantidade e espécie.`;
  } else if (contentDiff.length) {
    status = "div";
    detail = `Quantidade do conteúdo diverge: PL ${plText} · CRT ${crText}.`;
  } else if ((plA.indeterminate || crA.indeterminate) && !sameRaw) {
    status = "warn";
    detail = `Não foi possível determinar com segurança a embalagem externa e o conteúdo; conferir manualmente, sem presumir divergência (PL: ${plText} · CRT: ${crText}).`;
  } else if (genericCrt || unknownQuantities) {
    status = "warn";
    detail = `Quantidade de volumes pode coincidir, mas a espécie ou alguma quantidade não está identificada (PL: ${plText} · CRT: ${crText}).`;
  } else if (contentOmitted.length) {
    detail = `Conforme com nota: os volumes externos conferem (${compositionText(plA.outer)}). O Campo 11 não descreve o conteúdo (${compositionText(plA.content)}); recomenda-se acrescentar essa descrição.`;
    note = `Conteúdo identificado no Packing List: ${compositionText(plA.content)}. Sugere-se acrescentar “contendo ${compositionText(plA.content)}” ao Campo 11.`;
  } else detail = `Volumes externos e espécies coincidem: ${compositionText(plA.outer)}.`;
  return {
    status, detail, note, pl, crt: cr, plText, crText,
    suggested: hasPl ? plText : hasCrt ? crText : "",
    action: status === "ok" && contentOmitted.length ? `Acrescentar ao Campo 11 a descrição do conteúdo: “contendo ${compositionText(plA.content)}”.` : status === "ok" ? "Nenhuma ação necessária." : "Descrever no Campo 11 do CRT a quantidade e a espécie dos volumes externos, incluindo unidades soltas; o conteúdo pode ser indicado após ‘contendo’.",
  };
}
