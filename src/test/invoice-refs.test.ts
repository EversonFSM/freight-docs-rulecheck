import { describe, it, expect } from "vitest";
import { crtInvoiceRefs, missingInvoiceRefs, suggestInvoiceRefs } from "@/lib/invoice-refs";

describe("Campo 17 x número da Invoice", () => {
  it("aceita a fatura citada no Campo 17", () => expect(missingInvoiceRefs(["INV-2024/0153"], ["Invoice nº INV-2024/0153", "Shipment No. 8899"])).toEqual([]));
  it("reconhece FATURAS no plural", () => expect(missingInvoiceRefs(["9912163175"], ["FATURAS 9912163175"])).toEqual([]));
  it("reconhece FACTURAS e INVOICES no plural", () => {
    expect(missingInvoiceRefs(["9912163175"], ["FACTURAS 9912163175"])).toEqual([]);
    expect(missingInvoiceRefs(["9912163175"], ["INVOICES 9912163175"])).toEqual([]);
  });
  it("reconhece FC e marcadores de número", () => expect(crtInvoiceRefs(["FC 000123", "Nº 456", "No. 789", "# 999"])).toEqual(["123", "456", "789", "999"]));
  it("separa vários números após um único rótulo", () => expect(crtInvoiceRefs(["FATURAS 123 / 456 e 789"])).toEqual(["123", "456", "789"]));
  it("compara ignorando zeros à esquerda e pontuação", () => {
    expect(missingInvoiceRefs(["00123"], ["FATURA Nº 123"])).toEqual([]);
    expect(missingInvoiceRefs(["INV-2024/0153"], ["Commercial Invoices INV 2024 0153"])).toEqual([]);
  });
  it("mantém uma fatura realmente faltante", () => expect(missingInvoiceRefs(["123", "999"], ["FATURAS 123"])).toEqual(["999"]));
  it("sugestão repete o texto atual quando todas estão citadas", () => expect(suggestInvoiceRefs(["FATURAS 9912163175"], ["9912163175"])).toBe("FATURAS 9912163175"));
  it("sugestão acrescenta a faltante uma única vez", () => expect(suggestInvoiceRefs(["FATURAS 123 / 456"], ["123", "456", "789", "789"])).toBe("FATURAS 123 / 456, 789"));
  it("Shipment No. igual ao número não conta como fatura", () => expect(missingInvoiceRefs(["8899"], ["Shipment No. 8899"])).toEqual(["8899"]));
  it("ignora SO/PO/DN/Delivery", () => expect(missingInvoiceRefs(["4500123"], ["PO 4500123", "DN 4500123", "Delivery 4500123"])).toEqual(["4500123"]));
  it("não aceita correspondência parcial", () => expect(missingInvoiceRefs(["153"], ["Invoice 1530"])).toEqual(["153"]));
});
