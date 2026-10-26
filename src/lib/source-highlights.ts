// Browser-safe matching between audited values and the text of the original PDF.
export type HighlightTerm = { kind: "num"; v: number } | { kind: "text"; v: string };

const normText = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");

/** Every common way a number can be printed in BR/EN trade documents. */
export function numberVariants(v: number): string[] {
  const out = new Set<string>();
  for (let d = 0; d <= 5; d++) {
    if (Math.abs(Number(v.toFixed(d)) - v) > 1e-9) continue;
    for (let dd = d; dd <= Math.max(d, 3); dd++) {
      const fixed = Math.abs(v).toFixed(dd);
      const [int = "", dec] = fixed.split(".");
      const grouped = (sep: string) => int.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
      const tail = (s: string) => (dec ? s + dec : "");
      out.add(grouped(".") + tail(","));
      out.add(grouped(",") + tail("."));
      out.add(int + tail(","));
      out.add(int + tail("."));
    }
  }
  return [...out].filter((s) => s.replace(/\D/g, "").length >= 2);
}

/** True when a PDF text fragment shows the term. Numbers must not be part of a longer number. */
export function textMatches(text: string, term: HighlightTerm): boolean {
  if (term.kind === "text") {
    const t = normText(term.v);
    if (t.length < 3) return false;
    const n = normText(text);
    return n.length >= 3 && (n.includes(t) || (n.length >= 6 && t.includes(n)));
  }
  const compact = text.replace(/\s+/g, "");
  return numberVariants(term.v).some((s) => {
    let i = compact.indexOf(s);
    while (i >= 0) {
      const before = compact[i - 1] ?? "", after = compact[i + s.length] ?? "";
      const nextIsDigit = /\d/.test(after) || (/[.,]/.test(after) && /\d/.test(compact[i + s.length + 1] ?? ""));
      const prevIsDigit = /\d/.test(before) || (/[.,]/.test(before) && /\d/.test(compact[i - 2] ?? ""));
      if (!prevIsDigit && !nextIsDigit) return true;
      i = compact.indexOf(s, i + 1);
    }
    return false;
  });
}
