import { describe, it, expect } from "vitest";
import { missingInvoiceRefs } from "@/lib/invoice-refs";
describe("Campo 17 x número da Invoice", () => {
  it("aceita a fatura citada no Campo 17", () => expect(missingInvoiceRefs(["INV-2024/0153"], ["Invoice nº INV-2024/0153", "Shipment No. 8899"])).toEqual([]));
  it("Shipment No. igual ao número não conta como fatura", () => expect(missingInvoiceRefs(["8899"], ["Shipment No. 8899"])).toEqual(["8899"]));
  it("ignora SO/PO/DN/Delivery", () => expect(missingInvoiceRefs(["4500123"], ["PO 4500123", "DN 4500123", "Delivery 4500123"])).toEqual(["4500123"]));
  it("não aceita correspondência parcial", () => expect(missingInvoiceRefs(["153"], ["Invoice 1530"])).toEqual(["153"]));
});
