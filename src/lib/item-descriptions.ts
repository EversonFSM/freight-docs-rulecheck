/**
 * Commercial description check: CRT (Campo 11) item description vs. the
 * Invoice / NF-e description declared for the same NCM. Browser-safe, pure.
 */

export const normalizeDescription = (s: string | null | undefined) =>
  (s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/(\d)\s+(ML|L|LT|KG|G|GR|UN|CM|MM|M)\b/g, "$1$2")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();

const tokens = (s: string) => new Set(normalizeDescription(s).split(" ").filter(Boolean));

/** Token similarity (Jaccard) between two descriptions, 0..1. */
export function descriptionSimilarity(a: string, b: string): number {
  const ta = tokens(a), tb = tokens(b);
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  return inter / (ta.size + tb.size - inter);
}

export type DescriptionCheck = {
  status: "ok" | "div" | "warn";
  crt: string | null;
  commercial: string | null;
  source: "invoice" | "nf" | null;
};

const MIN_SIMILARITY = 0.8;

/** Compares the CRT description with the Invoice (preferred) or NF-e description of the same NCM. */
export function checkItemDescription(input: { crt: string | null | undefined; invoice?: string | null | undefined; nf?: string | null | undefined }): DescriptionCheck {
  const crt = input.crt?.trim() || null;
  const inv = input.invoice?.trim() || null;
  const nf = input.nf?.trim() || null;
  const commercial = inv ?? nf;
  const source = inv ? "invoice" : nf ? "nf" : null;
  if (!crt || !commercial) return { status: "warn", crt, commercial, source };
  const same =
    normalizeDescription(crt).replace(/ /g, "") === normalizeDescription(commercial).replace(/ /g, "") ||
    descriptionSimilarity(crt, commercial) >= MIN_SIMILARITY;
  return { status: same ? "ok" : "div", crt, commercial, source };
}
