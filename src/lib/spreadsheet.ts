import * as XLSX from "xlsx";

export const SPREADSHEET_RE = /\.(xlsx|xls|csv)$/i;
export const isSpreadsheetName = (name: string) => SPREADSHEET_RE.test(name);

/** Converts every sheet into tab-separated text, entirely in memory. */
export function spreadsheetToText(bytes: Uint8Array, fileName: string, limit = 300_000): string {
  const csv = /\.csv$/i.test(fileName);
  const wb = csv ? XLSX.read(new TextDecoder().decode(bytes), { type: "string", raw: false }) : XLSX.read(bytes, { type: "array", dense: true });
  const out = wb.SheetNames.map((name) => {
    const sheet = wb.Sheets[name];
    const body = sheet ? XLSX.utils.sheet_to_csv(sheet, { FS: "\t", blankrows: false, strip: true }) : "";
    return `### Aba: ${name}\n${body}`;
  }).join("\n\n");
  return out.slice(0, limit);
}
