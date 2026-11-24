import * as XLSX from "xlsx";

export const SPREADSHEET_RE = /\.(xlsx|xls|csv)$/i;
export const isSpreadsheetName = (name: string) => SPREADSHEET_RE.test(name);

type Cell = string;
/** Removes blank rows and columns that are empty in every row. */
export function cleanRows(rows: unknown[][]): Cell[][] {
  const text = rows.map((r) => r.map((c) => (c == null ? "" : String(c).replace(/\s+/g, " ").trim())));
  const filled = text.filter((r) => r.some(Boolean));
  const width = Math.max(0, ...filled.map((r) => r.length));
  const keep = Array.from({ length: width }, (_, i) => filled.some((r) => r[i])).map((k, i) => (k ? i : -1)).filter((i) => i >= 0);
  return filled.map((r) => keep.map((i) => r[i] ?? ""));
}

/**
 * Converts the spreadsheet into compact tab-separated text, entirely in memory.
 * Hidden sheets, empty sheets, blank rows and empty columns are dropped to save tokens.
 */
export function spreadsheetToText(bytes: Uint8Array, fileName: string, limit = 120_000): string {
  const csv = /\.csv$/i.test(fileName);
  const wb = csv ? XLSX.read(new TextDecoder().decode(bytes), { type: "string", raw: false }) : XLSX.read(bytes, { type: "array", dense: true });
  const hidden = new Set((wb.Workbook?.Sheets ?? []).filter((s) => s.Hidden).map((s) => s.name));
  const out = wb.SheetNames.filter((name) => !hidden.has(name)).map((name) => {
    const sheet = wb.Sheets[name];
    const rows = sheet ? cleanRows(XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, defval: "" })) : [];
    const cells = rows.flat().filter(Boolean).length;
    return cells < 2 ? "" : `### Aba: ${name}\n${rows.map((r) => r.join("\t").replace(/\t+$/, "")).join("\n")}`;
  }).filter(Boolean).join("\n\n");
  return out.slice(0, limit);
}
