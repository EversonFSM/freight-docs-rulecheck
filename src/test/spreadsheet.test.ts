import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { spreadsheetToText, isSpreadsheetName } from "@/lib/spreadsheet";
describe("planilhas", () => {
  it("reconhece xlsx, xls e csv", () => expect(["a.xlsx", "b.XLS", "c.csv", "d.pdf"].map(isSpreadsheetName)).toEqual([true, true, true, false]));
  it("lê CSV como texto tabular", () => expect(spreadsheetToText(new TextEncoder().encode("NCM,Qtd\n3405.90.00,12\n"), "x.csv")).toContain("3405.90.00\t12"));
  it("lê todas as abas do XLSX", () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Invoice", "INV-1"], ["Total", 10000]]), "Fatura");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Peso", 727]]), "PL");
    const t = spreadsheetToText(new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" })), "x.xlsx");
    expect(t).toContain("### Aba: Fatura\nInvoice\tINV-1\nTotal\t10000");
    expect(t).toContain("### Aba: PL\nPeso\t727");
  });
});
describe("limpeza das planilhas", () => {
  it("descarta linhas em branco, colunas vazias e abas vazias ou ocultas", () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["NCM", "", "Qtd"], ["", "", ""], ["3405", "", 12]]), "Itens");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([[""]]), "Vazia");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Lixo", 1]]), "Oculta");
    wb.Workbook = { Sheets: [{ name: "Itens" }, { name: "Vazia" }, { name: "Oculta", Hidden: 1 }] };
    const t = spreadsheetToText(new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" })), "x.xlsx");
    expect(t).toBe("### Aba: Itens\nNCM\tQtd\n3405\t12");
  });
});
