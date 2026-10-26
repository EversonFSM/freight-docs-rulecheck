import type { ExtractedDoc } from "./extraction-schema";

// Browser-safe comparison of package species (espécie de embalagem) between Packing Lists and CRT Campo 11.
export type PackageKind = "pallet" | "ibc" | "drum" | "box" | "bag" | "bale" | "crate" | "other";
export type PackStatus = "ok" | "warn" | "div";
export const KIND_LABEL: Record<PackageKind, string> = {
  pallet: "pallets", ibc: "IBCs/contêineres", drum: "tambores", box: "caixas", bag: "sacos/big bags", bale: "fardos", crate: "engradados", other: "outros volumes",
};
const PATTERNS: [PackageKind, RegExp][] = [
  ["ibc", /\b(ibcs?|contentores?|containers?\s*ibc|conteineres?|cont[eê]iner(es)?|tot(e|es)\b|tanques?\s*intermedi)/],
  ["drum", /\b(tambor(es)?|tambores|drums?|bombonas?|barri[ls]|tonel|tonéis|tambo)/],
  ["box", /\b(caixas?|cajas?|boxes|box|cartons?|cx\.?|ctns?)\b/],
  ["bag", /\b(sacos?|sacas?|bags?|big\s*bags?|bolsas?)\b/],
  ["bale", /\b(fardos?|bales?)\b/],
  ["crate", /\b(engradados?|crates?|jaulas?)\b/],
  ["pallet", /\b(pallets?|paletes?|paletas?|plt?s?\.?)\b/],
];
const clean = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export function classifyPackage(text: string | null | undefined): PackageKind {
  const t = clean(text ?? "");
  for (const [kind, re] of PATTERNS) if (re.test(t)) return kind;
  return "other";
}

/** Quantities per kind declared in free text, e.g. "18 pallets de madeira e 6 IBCs". */
export function parsePackageText(text: string | null | undefined): Partial<Record<PackageKind, number>> {
  const out: Partial<Record<PackageKind, number>> = {};
  const t = clean(text ?? "");
  const re = /(\d+(?:[.,]\d+)?)\s*(?:\(\w+\)\s*)?([a-z]+(?:\s+[a-z]+)?)/g;
  for (const m of t.matchAll(re)) {
    const word = m[2] ?? "", count = m[1] ?? "0";
    const kind = classifyPackage(word);
    if (kind === "other" && !/^(volumes?|vol|bultos?|embalage(m|ns)|unidades?|packages?|pkgs?)\b/.test(word)) continue;
    out[kind] = (out[kind] ?? 0) + Number(count.replace(",", "."));
  }
  for (const [kind, p] of PATTERNS) if (out[kind] == null && p.test(t)) out[kind] = NaN; // mentioned without count
  return out;
}

export function packageComposition(docs: ExtractedDoc[]) {
  const out: Partial<Record<PackageKind, number>> = {};
  for (const d of docs) {
    const listed = (d.packages ?? []).filter((p) => p.kind || p.description);
    const part: Partial<Record<PackageKind, number>> = {};
    if (listed.length) for (const p of listed) {
      const kind = classifyPackage(`${p.kind ?? ""} ${p.description ?? ""}`);
      part[kind] = (part[kind] ?? 0) + (p.quantity ?? NaN);
    } else Object.assign(part, parsePackageText(d.packaging_description));
    for (const [k, v] of Object.entries(part) as [PackageKind, number][]) out[k] = out[k] == null ? v : out[k]! + v;
  }
  return out;
}

export const compositionText = (c: Partial<Record<PackageKind, number>>) =>
  Object.entries(c).map(([k, v]) => `${Number.isFinite(v) ? v : "?"} ${KIND_LABEL[k as PackageKind]}`).join(" e ") || "espécie não informada";

export function reconcilePackaging(packing: ExtractedDoc[], crt: ExtractedDoc | null) {
  const pl = packageComposition(packing), cr = crt ? packageComposition([crt]) : {};
  const plKinds = Object.keys(pl) as PackageKind[], crKinds = Object.keys(cr) as PackageKind[];
  const plText = compositionText(pl), crText = compositionText(cr);
  const specific = plKinds.filter((k) => k !== "pallet" && k !== "other");
  const omitted = specific.filter((k) => !crKinds.includes(k));
  const countDiff = plKinds.filter((k) => crKinds.includes(k) && Number.isFinite(pl[k]) && Number.isFinite(cr[k]) && pl[k] !== cr[k]);
  let status: PackStatus = "ok", detail: string;
  if (!plKinds.length || !crKinds.length) {
    status = "warn";
    detail = `Espécie de embalagem não identificada ${!plKinds.length ? "no Packing List" : "no Campo 11 do CRT"}; conferir manualmente (PL: ${plText} · CRT: ${crText}).`;
  } else if (omitted.length) {
    status = "div";
    detail = `Divergência de espécie de embalagem: o PL indica ${plText}, enquanto o Campo 11 do CRT declara ${crText}, omitindo ou generalizando ${omitted.map((k) => KIND_LABEL[k]).join(", ")}. Risco aduaneiro: a conferência física pode não reconhecer os volumes declarados, gerando retenção, exigência de retificação ou multa.`;
  } else if (countDiff.length) {
    status = "div";
    detail = `Quantidade por espécie diverge: PL ${plText} · CRT ${crText}.`;
  } else if ([...plKinds, ...crKinds].some((k) => !Number.isFinite(pl[k] ?? NaN) || !Number.isFinite(cr[k] ?? NaN))) {
    status = "warn";
    detail = `Espécies coincidem, mas há quantidades por espécie não informadas (PL: ${plText} · CRT: ${crText}).`;
  } else detail = `Composição das embalagens coincide: ${plText}.`;
  return {
    status, detail, pl, crt: cr, plText, crText,
    suggested: plKinds.length ? plText : crText,
    action: status === "ok" ? "Nenhuma ação necessária." : "Descrever no Campo 11 do CRT a quantidade e a espécie de cada embalagem conforme o Packing List (ex.: pallets de madeira e IBCs/tambores separadamente).",
  };
}
