// Browser-safe recognition of Brazil's land borders with Mercosur/associated countries and
// reconciliation of CRT freight: Campo 22 legs x Campo 15 (total) x Campo 19 (external), using Campo 18.

export type Country = "AR" | "UY" | "PY" | "BO" | "CL";
export type LegKind = "national" | "international" | "extra" | "unknown";
export type FreightStatus = "ok" | "warn" | "div";

export type Crossing = { country: Country; br: string[]; foreign: string[]; label: string; note?: string | undefined };

export const COUNTRY_NAME: Record<Country | "BR", string> = { BR: "Brasil", AR: "Argentina", UY: "Uruguai", PY: "Paraguai", BO: "Bolívia", CL: "Chile" };

const X = (country: Country, br: string[], foreign: string[], label: string, note?: string): Crossing => ({ country, br, foreign, label, note });

export const CROSSINGS: Crossing[] = [
  // Brasil x Argentina
  X("AR", ["uruguaiana"], ["paso de los libres"], "Uruguaiana (BR) x Paso de los Libres (AR)"),
  X("AR", ["sao borja"], ["santo tome"], "São Borja (BR) x Santo Tomé (AR)"),
  X("AR", ["foz do iguacu", "foz"], ["puerto iguazu"], "Foz do Iguaçu (BR) x Puerto Iguazú (AR)"),
  X("AR", ["dionisio cerqueira", "barracao"], ["bernardo de irigoyen"], "Dionísio Cerqueira (BR) x Bernardo de Irigoyen (AR)"),
  X("AR", ["porto maua"], ["alba posse"], "Porto Mauá (BR) x Alba Posse (AR)"),
  X("AR", ["porto xavier"], ["san javier"], "Porto Xavier (BR) x San Javier (AR)"),
  X("AR", ["itaqui"], ["alvear"], "Itaqui (BR) x Alvear (AR)"),
  // Brasil x Uruguai
  X("UY", ["santana do livramento", "livramento"], ["rivera"], "Santana do Livramento (BR) x Rivera (UY)"),
  X("UY", ["jaguarao"], ["rio branco"], "Jaguarão (BR) x Río Branco (UY)"),
  X("UY", ["chui"], ["chuy"], "Chuí (BR) x Chuy (UY)"),
  X("UY", ["acegua"], ["acegua uy", "acegua uruguai", "acegua uruguay"], "Aceguá (BR) x Aceguá (UY)"),
  X("UY", ["barra do quarai"], ["bella union"], "Barra do Quaraí (BR) x Bella Unión (UY)"),
  X("UY", ["quarai"], ["artigas"], "Quaraí (BR) x Artigas (UY)"),
  // Brasil x Paraguai
  X("PY", ["foz do iguacu", "foz", "ponte da amizade"], ["ciudad del este"], "Foz do Iguaçu (BR) x Ciudad del Este (PY)"),
  X("PY", ["ponta pora"], ["pedro juan caballero"], "Ponta Porã (BR) x Pedro Juan Caballero (PY)"),
  X("PY", ["mundo novo"], ["salto del guaira"], "Mundo Novo (BR) x Salto del Guairá (PY)"),
  X("PY", ["guaira"], ["salto del guaira"], "Guaíra (BR) x Salto del Guairá (PY)"),
  X("PY", ["santa helena"], ["puerto indio"], "Santa Helena (BR) x Puerto Indio (PY)"),
  X("PY", ["porto murtinho"], ["carmelo peralta"], "Porto Murtinho (BR) x Carmelo Peralta (PY)"),
  // Brasil x Bolívia
  X("BO", ["corumba", "agesa"], ["puerto quijarro", "arroyo concepcion", "puerto suarez"], "Corumbá/Agesa (BR) x Puerto Quijarro / Arroyo Concepción / Puerto Suárez (BO)"),
  X("BO", ["caceres"], ["san matias"], "Cáceres (BR) x San Matías (BO)"),
  X("BO", ["guajara mirim"], ["guayaramerin"], "Guajará-Mirim (BR) x Guayaramerín (BO)"),
  X("BO", ["brasileia", "epitaciolandia"], ["cobija"], "Brasiléia/Epitaciolândia (BR) x Cobija (BO)"),
  // Brasil x Chile (sem fronteira terrestre: trânsito pela Argentina)
  X("CL", [], ["cristo redentor", "los libertadores", "uspallata", "los andes"], "Paso Cristo Redentor / Los Libertadores (Uspallata AR x Los Andes CL)", "Trânsito pela Argentina"),
  X("CL", [], ["paso de jama", "jama", "susques", "san pedro de atacama"], "Paso de Jama (AR x CL)", "Trânsito pela Argentina"),
];

const COUNTRY_RE: Record<Country | "BR", RegExp> = {
  BR: /\b(br|bra|brasil|brazil)\b/,
  AR: /\b(ar|arg|argentina)\b/,
  UY: /\b(uy|uru|uruguai|uruguay)\b/,
  PY: /\b(py|par|paraguai|paraguay)\b/,
  BO: /\b(bo|bol|bolivia)\b/,
  CL: /\b(cl|chi|chile)\b/,
};

export const clean = (s: string | null | undefined) =>
  ` ${(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim()} `;
const has = (t: string, names: string[]) => names.some((nm) => t.includes(` ${nm} `));
const countriesIn = (t: string) => (Object.keys(COUNTRY_RE) as (Country | "BR")[]).filter((c) => COUNTRY_RE[c].test(t));

export type BorderDetection = { crossing: Crossing | null; transit: Crossing | null; country: Country | null; label: string };

/** Identifies the land border (and Chile transit pass, if any) from Campo 18 + Campo 22 text. */
export function detectBorder(...texts: (string | null | undefined)[]): BorderDetection {
  const t = clean(texts.filter(Boolean).join(" | "));
  const codes = countriesIn(t);
  const transit = CROSSINGS.find((c) => c.country === "CL" && has(t, c.foreign)) ?? null;
  let best: Crossing | null = null, bestScore = 0;
  for (const c of CROSSINGS) {
    if (c.country === "CL") continue;
    let s = (has(t, c.br) ? 2 : 0) + (has(t, c.foreign) ? 3 : 0);
    if (!s) continue;
    if (codes.includes(c.country)) s += 1;
    if (s > bestScore) { best = c; bestScore = s; }
  }
  const country: Country | null = best?.country ?? (transit ? "CL" : null) ?? (codes.find((c) => c !== "BR") as Country | undefined) ?? null;
  const label = best
    ? `${best.label}${transit ? ` · ${transit.label}` : ""}`
    : transit ? transit.label : country ? `Fronteira Brasil x ${COUNTRY_NAME[country]} (ponto não identificado)` : "Fronteira não identificada";
  return { crossing: best, transit, country, label };
}

/** Additional charges in Campo 22 that are not a freight leg (customs, tolls, insurance, fees...). */
const EXTRA_RE = / (gastos?|gastos? a fob|gastos? adiciona\w*|despesas?|desp|taxas?|tarifas?|pedagios?|seguro|armazenagem|estadia|estadias|ad valorem|advalorem|gris|escolta|carga e descarga|descarga|carregamento|despachante|honorarios|sobretaxa|adicional|thc|desconsolidacao) /;

/** Classifies a Campo 22 freight leg as national (origin → border) or international (border → destination). */
export function classifyLeg(description: string | null | undefined, border: BorderDetection, destinations: string[] = []): LegKind {
  const t = clean(description);
  if (EXTRA_RE.test(t)) return "extra";
  if (destinations.some((d) => t.includes(d))) return "international";
  if (/ (nacional|domestico|interno|trecho brasileiro|territorio brasileiro|ate a fronteira|ate fronteira|origem (a|ao|ate|x) fronteira) /.test(t)) return "national";
  if (/ (internacional|externo|exterior|fronteira (a|ao|ate|x) destino|alem da fronteira|ate o destino) /.test(t)) return "international";
  const foreignPlace = CROSSINGS.some((c) => has(t, c.foreign)) || countriesIn(t).some((c) => c !== "BR");
  const brBorder = border.crossing ? has(t, border.crossing.br) : CROSSINGS.some((c) => has(t, c.br));
  if (foreignPlace) return "international";
  if (brBorder || countriesIn(t).includes("BR")) return "national";
  return "unknown";
}

export const LEG_LABEL: Record<LegKind, string> = { national: "Nacional (origem → fronteira)", international: "Internacional (fronteira → destino)", extra: "Gasto adicional", unknown: "Trecho não classificado" };

type Leg = { description: string | null; value: number | null };
export type FreightInput = { legs: Leg[]; total: number | null; external: number | null; customs: string | null; itinerary: string | null; currency?: string | null; /** CRT destination and Campo 11 text: foreign places that mark the international leg. */ destination?: string | null; campo11?: string | null };
export type FreightReconciliation = {
  status: FreightStatus;
  border: BorderDetection;
  legs: (Leg & { kind: LegKind })[];
  sum: number | null;
  totalStatus: FreightStatus; totalDetail: string;
  externalStatus: FreightStatus; externalDetail: string; externalLeg: number | null;
  /** Reasons the freight check lacks documentary support; any entry keeps the status "A confirmar". */
  toConfirm: string[];
};

/** Label for freight checks that are not divergent but lack documentary support. */
export const TO_CONFIRM_LABEL = "A confirmar";

const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.01, Math.abs(b) * 0.005);
const fmt = (v: number | null, cur = "") => (v == null ? "—" : `${cur ? cur + " " : ""}${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

/** Frequent foreign destinations (Argentine Santa Fe hub) recognized even when only cited in Campo 22. */
export const KNOWN_DESTINATIONS = ["san lorenzo", "rosario", "santa fe", "buenos aires", "cordoba", "mendoza", "montevideo", "asuncion", "santiago", "santa cruz de la sierra"];
const BR_PLACES = new Set(CROSSINGS.flatMap((c) => c.br));
/** Foreign destination places (cleaned, padded) from the CRT destination and Campo 11 text. */
export function destinationPlaces(...texts: (string | null | undefined)[]): string[] {
  const out = new Set<string>();
  for (const c of CROSSINGS) for (const f of c.foreign) if (texts.some((x) => clean(x).includes(` ${f} `))) out.add(` ${f} `);
  for (const d of KNOWN_DESTINATIONS) if (texts.some((x) => clean(x).includes(` ${d} `))) out.add(` ${d} `);
  for (const x of texts.slice(0, 1)) {
    for (const part of (x ?? "").split(/[,/\-(]/).slice(0, 2)) {
      const city = clean(part).trim();
      if (city.length >= 4 && !BR_PLACES.has(city) && !COUNTRY_RE.BR.test(` ${city} `) && !Object.values(COUNTRY_RE).some((r) => r.test(` ${city} `))) out.add(` ${city} `);
    }
  }
  return [...out];
}

export function reconcileFreight(i: FreightInput): FreightReconciliation {
  const border = detectBorder(i.customs, i.itinerary, i.campo11, ...i.legs.map((l) => l.description));
  const destinations = destinationPlaces(i.destination, i.campo11);
  const missingValue = i.legs.filter((l) => l.value == null);
  const legs = i.legs.filter((l) => l.value != null).map((l) => ({ ...l, kind: classifyLeg(l.description, border, destinations) }));
  // With exactly two legs and one classified, the other is the complement.
  const freightLegs = legs.filter((l) => l.kind !== "extra");
  if (freightLegs.length === 2) {
    const [a, b] = freightLegs as [typeof legs[0], typeof legs[0]];
    if (a.kind !== "unknown" && b.kind === "unknown") b.kind = a.kind === "national" ? "international" : "national";
    if (b.kind !== "unknown" && a.kind === "unknown") a.kind = b.kind === "national" ? "international" : "national";
  }
  const cur = i.currency ?? "";
  const sum = legs.length ? legs.reduce((s, l) => s + (l.value ?? 0), 0) : null;
  const toConfirm: string[] = [];
  if (!legs.length) toConfirm.push("Campo 22 sem trechos de frete valorados.");
  if (missingValue.length) toConfirm.push(`Campo 22 com ${missingValue.length} trecho(s) sem valor legível: ${missingValue.map((l) => l.description ?? "trecho").join(", ")}.`);
  if (i.total == null) toConfirm.push("Campo 15 sem total de frete.");
  if (i.external == null) toConfirm.push("Campo 19 sem frete externo.");
  if (!border.country) toConfirm.push("Campo 18 sem fronteira reconhecida (Brasil x AR/UY/PY/BO/CL).");
  const destCity = i.destination ? clean(i.destination.split(/[,/\-(]/)[0]) : "";
  const intl = legs.filter((l) => l.kind === "international");
  if (destCity.trim().length >= 4 && !BR_PLACES.has(destCity.trim())) {
    if (!intl.length) toConfirm.push(`Trecho internacional incompleto: o Campo 22 não traz trecho até o destino ${i.destination}.`);
    else if (!intl.some((l) => clean(l.description).includes(destCity))) toConfirm.push(`Trecho internacional incompleto: o Campo 22 não cita o destino final ${i.destination} (${intl.map((l) => l.description ?? "trecho").join(", ")}).`);
  }
  const unknown = legs.filter((l) => l.kind === "unknown");
  if (unknown.length) toConfirm.push(`Trecho(s) do Campo 22 sem classificação nacional/internacional: ${unknown.map((l) => l.description ?? "trecho").join(", ")}.`);
  const totalStatus: FreightStatus = sum == null || i.total == null || missingValue.length ? "warn" : near(sum, i.total) ? "ok" : "div";
  const totalDetail = totalStatus === "warn"
    ? `A confirmar: ${missingValue.length && sum != null && i.total != null ? "há trecho do Campo 22 sem valor, a soma não pode ser fechada" : "trechos do Campo 22 ou total do Campo 15 não informados"}.`
    : totalStatus === "ok" ? `Soma dos trechos do Campo 22 (${fmt(sum, cur)}) confere com o Campo 15.`
    : `Soma dos trechos do Campo 22 (${fmt(sum, cur)}) difere do Campo 15 (${fmt(i.total, cur)}).`;

  let externalStatus: FreightStatus = "warn", externalLeg: number | null = null, externalDetail = "A confirmar: Campo 19 ou trechos do Campo 22 não informados.";
  if (i.external != null && legs.length) {
    const idx = legs.map((l, k) => (near(l.value ?? NaN, i.external!) ? k : -1)).filter((k) => k >= 0);
    const pick = idx.find((k) => legs[k]!.kind === "international") ?? idx.find((k) => legs[k]!.kind !== "extra") ?? idx[0];
    if (pick != null) {
      externalLeg = pick;
      const l = legs[pick]!;
      externalStatus = l.kind === "unknown" || l.kind === "extra" ? "warn" : "ok";
      externalDetail = l.kind === "national"
        ? `Campo 19 (${fmt(i.external, cur)}) reflete o trecho até a fronteira "${l.description ?? "—"}" — aceito quando a aduana compradora externa (ex.: Argentina ou Bolívia) é a referência.`
        : l.kind === "international"
          ? `Campo 19 (${fmt(i.external, cur)}) reflete o trecho internacional além da fronteira "${l.description ?? "—"}".`
          : l.kind === "extra" ? `A confirmar: Campo 19 (${fmt(i.external, cur)}) coincide com o gasto adicional "${l.description ?? "—"}", não com um trecho de frete.`
          : `A confirmar: Campo 19 (${fmt(i.external, cur)}) coincide com o trecho "${l.description ?? "—"}", mas o Campo 22 não permite classificá-lo como nacional ou internacional.`;
    } else {
      externalStatus = "div";
      externalDetail = `Campo 19 (${fmt(i.external, cur)}) não coincide com nenhum trecho desdobrado do Campo 22 (${legs.map((l) => fmt(l.value, cur)).join(" / ")}).`;
    }
  }
  const status: FreightStatus = [totalStatus, externalStatus].includes("div") ? "div" : [totalStatus, externalStatus].includes("warn") || toConfirm.length ? "warn" : "ok";
  return { toConfirm, status, border, legs, sum, totalStatus, totalDetail, externalStatus, externalDetail, externalLeg };
}

/**
 * Detailed "Valor sugerido" for Campo 22: one line per freight leg, additional charges listed apart,
 * and the sum checked against Campo 15. Never fills a missing value (not even by difference).
 */
export function freightSuggestion(r: FreightReconciliation, i: FreightInput): string {
  const cur = i.currency ?? "";
  const missing = i.legs.filter((l) => l.value == null);
  const freight = r.legs.filter((l) => l.kind !== "extra");
  const extras = r.legs.filter((l) => l.kind === "extra");
  const lines: string[] = ["Trechos de frete:"];
  freight.forEach((l, k) => lines.push(`${k + 1}) ${LEG_LABEL[l.kind]} — ${l.description ?? "trecho"}: ${fmt(l.value, cur)}`));
  missing.forEach((l) => lines.push(`- ${l.description ?? "trecho"}: valor a confirmar com o transportador (não informado no CRT)`));
  if (!freight.length && !missing.length) lines.push("- Desdobrar o frete em trecho nacional (origem → fronteira) e internacional (fronteira → destino), com valores do transportador");
  else if (freight.length === 1 && !missing.length) lines.push("- Frete em trecho único: desdobrar em nacional e internacional com valores do transportador");
  const fSum = freight.reduce((s, l) => s + (l.value ?? 0), 0);
  if (freight.length) lines.push(`Subtotal do frete: ${fmt(fSum, cur)}`);
  if (extras.length) {
    lines.push("Gastos adicionais (separados do frete):");
    extras.forEach((l) => lines.push(`- ${l.description ?? "gasto"}: ${fmt(l.value, cur)}`));
    lines.push(`Subtotal de gastos adicionais: ${fmt(extras.reduce((s, l) => s + (l.value ?? 0), 0), cur)}`);
  }
  const parts = [freight.length ? "frete" : "", extras.length ? "gastos adicionais" : ""].filter(Boolean).join(" + ");
  const check = r.totalStatus === "ok" ? "confere" : r.totalStatus === "div" ? "diverge" : "a confirmar";
  lines.push(missing.length || r.sum == null
    ? `Soma: a confirmar — não fechada sem todos os valores · Campo 15: ${fmt(i.total, cur)}`
    : `Soma (${parts}): ${fmt(r.sum, cur)} · Campo 15: ${fmt(i.total, cur)} → ${check}`);
  lines.push(`Campo 19: ${fmt(i.external, cur)} — deve ser igual a um dos trechos de frete`);
  return lines.join("\n");
}
