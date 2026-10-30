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
