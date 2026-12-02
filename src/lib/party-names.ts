// Comparação de partes (remetente, destinatário, exportador, transportador). Browser-safe e puro.

/** CNPJ (14 dígitos) ou CUIT/CUIL/RUT/RUC (11–12 dígitos) identificados no texto; só dígitos. */
export function taxIds(s: string | null | undefined): string[] {
  const text = s ?? "";
  const ids = new Set<string>();
  for (const m of text.matchAll(/\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/g)) ids.add(m[0].replace(/\D/g, ""));
  for (const m of text.matchAll(/\b\d{2}-?\d{8}-?\d\b/g)) ids.add(m[0].replace(/\D/g, ""));
  for (const m of text.matchAll(/(?:CNPJ|CUIT|CUIL|RUT|RUC|NIT|TAX\s*ID)\s*(?:N[º°o.]*)?\s*[:.-]?\s*([\d./-]{11,20})/gi)) {
    const d = (m[1] ?? "").replace(/\D/g, "");
    if (d.length >= 11 && d.length <= 14) ids.add(d);
  }
  return [...ids];
}

const ABBR: [RegExp, string][] = [
  [/\bLIMITADA\b|\bLTDA\b|\bLTD\b|\bS\s?R\s?L\b|\bSOCIEDAD DE RESPONSABILIDAD LIMITADA\b/g, ""],
  [/\bSOCIEDADE? ANONIMA\b|\bS\s?A\b|\bS\s?A\s?E\b|\bINC\b|\bCORP\b|\bCORPORATION\b|\bLLC\b|\bGMBH\b/g, ""],
  [/\bEIRELI\b|\bEPP\b|\bME\b|\bSAIC\b|\bSACI\b|\bSAIC\b/g, ""],
  [/\bCOMPANHIA\b|\bCOMPANIA\b|\bCOMPANY\b|\bCIA\b|\bCO\b/g, "CIA"],
  [/\bINDUSTRIAS?\b|\bINDUSTRIAL\b|\bINDS?\b/g, "IND"],
  [/\bCOMERCIO\b|\bCOMERCIAL\b|\bCOM\b|\bCOML\b/g, "COM"],
  [/\bIMPORTACAO\b|\bIMPORTADORA\b|\bIMPORTACION\b|\bIMP\b/g, "IMP"],
  [/\bEXPORTACAO\b|\bEXPORTADORA\b|\bEXPORTACION\b|\bEXP\b/g, "EXP"],
  [/\bTRANSPORTES?\b|\bTRANSPORTADORA\b|\bTRANSP\b|\bTRANS\b/g, "TRANSP"],
  [/\bDISTRIBUIDORA\b|\bDISTRIBUIDOR\b|\bDISTRIB\b|\bDIST\b/g, "DIST"],
  [/\bBRASIL\b|\bBRAZIL\b/g, "BR"],
  [/\bDO\b|\bDA\b|\bDE\b|\bDEL\b|\bDOS\b|\bDAS\b|\bE\b|\bY\b|\bAND\b|\bTHE\b|\bLA\b|\bEL\b/g, ""],
];

/** Nome normalizado: sem CNPJ/endereço, acentos, pontuação, formas societárias; abreviações padronizadas. */
export function partyKey(s: string | null | undefined): string {
  let t = (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  t = t.split(/\s[-–|·]\s|\b(?:CNPJ|CUIT|CUIL|RUT|RUC|NIT|TAX\s*ID)\b|,|\n/)[0] ?? "";
  t = t.replace(/[^A-Z0-9 ]+/g, " ").replace(/\b([A-Z]) (?=[A-Z]\b)/g, "$1");
  for (const [re, to] of ABBR) t = t.replace(re, to);
  return t.replace(/\s+/g, " ").trim();
}

/**
 * true/false quando comparável; null sem dado. Com identificador fiscal nos dois lados, só o CNPJ/CUIT decide.
 * Sem ele, compara o nome normalizado (abreviações e formas societárias não contam como divergência).
 */
export function sameParty(a: string | null | undefined, b: string | null | undefined): boolean | null {
  if (!a?.trim() || !b?.trim()) return null;
  const ia = taxIds(a), ib = taxIds(b);
  if (ia.length && ib.length) return ia.some((id) => ib.includes(id));
  const x = partyKey(a), y = partyKey(b);
  if (!x || !y) return null;
  if (x === y) return true;
  const tx = x.split(" "), ty = y.split(" ");
  const [short, long] = tx.length <= ty.length ? [tx, ty] : [ty, tx];
  // Todas as palavras do nome curto aparecem no longo, ou como prefixo (abreviação) de uma palavra do longo.
  return short.every((w) => long.some((l) => l === w || (w.length >= 3 && l.startsWith(w))));
}

/** O nome mais completo entre variantes da mesma parte (mais letras), para sugerir no CRT. */
export function fullestName(names: (string | null | undefined)[]): string | null {
  const v = names.map((n) => n?.trim()).filter((n): n is string => !!n);
  return v.sort((a, b) => partyKey(b).replace(/ /g, "").length - partyKey(a).replace(/ /g, "").length || b.length - a.length)[0] ?? null;
}

/** Agrupa variantes da mesma parte; retorna um nome por parte distinta (o mais completo). */
export function distinctParties(names: (string | null | undefined)[]): string[] {
  const groups: string[][] = [];
  for (const n of names.map((x) => x?.trim()).filter((x): x is string => !!x)) {
    const g = groups.find((grp) => grp.some((m) => sameParty(m, n)));
    if (g) g.push(n); else groups.push([n]);
  }
  return groups.map((g) => fullestName(g)!);
}
