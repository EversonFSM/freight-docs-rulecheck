import { describe, expect, it } from "vitest";
import { reconcileDangerousGoods } from "@/lib/dangerous-goods";
import type { ExtractedDoc, FileExtraction } from "@/lib/extraction-schema";

const doc = (docType: FileExtraction["docType"], un: string | null, risk: string | null): FileExtraction => ({
  docType, fileName: `${docType}.pdf`, data: { un_number: un, risk_class: risk, items: [] } as unknown as ExtractedDoc,
});
describe("ONU e Classe de Risco", () => {
  it("compares explicit ONU and risk class declarations across all five categories", () => {
    const result = reconcileDangerousGoods(["invoice", "packing", "crt", "nf", "due"].map((k) => doc(k as FileExtraction["docType"], "UN 1203", "3")));
    expect(result.status).toBe("ok");
    expect(result.rows[0]?.unNumber).toBe("1203");
  });
  it("flags conflicting classes for the same ONU", () => {
    expect(reconcileDangerousGoods([doc("invoice", "1203", "3"), doc("crt", "1203", "6.1")]).status).toBe("div");
  });
  it("warns when the CRT omits a declaration found in another document", () => {
    expect(reconcileDangerousGoods([doc("invoice", "1203", "3"), doc("crt", null, null)]).status).toBe("warn");
  });
  it("warns for different ONU numbers instead of assuming a matching class is sufficient", () => {
    expect(reconcileDangerousGoods([doc("invoice", "1203", "3"), doc("crt", "1263", "3")]).rows.map((r) => r.status)).toEqual(["warn", "warn"]);
  });
  it("never certifies an undeclared load as non-dangerous", () => {
    const result = reconcileDangerousGoods([doc("crt", null, null)]);
    expect(result.status).toBe("warn");
    expect(result.rows).toEqual([]);
  });
  it("requires both fields and preserves leading zeros", () => {
    const result = reconcileDangerousGoods([doc("invoice", "ONU 0004", "1.1"), doc("crt", "0004", null)]);
    expect(result.rows[0]?.unNumber).toBe("0004");
    expect(result.status).toBe("warn");
  });
  it("keeps multiple declarations paired per item, not aggregated by NCM", () => {
    const invoice = doc("invoice", null, null);
    invoice.data.items = [{ ncm: "3824.99.99", un_number: "1203", risk_class: "3" }, { ncm: "3824.99.99", un_number: "2810", risk_class: "6.1" }] as ExtractedDoc["items"];
    const crt = doc("crt", null, null);
    crt.data.items = [...invoice.data.items];
    const result = reconcileDangerousGoods([invoice, crt]);
    expect(result.status).toBe("ok");
    expect(result.rows.map((r) => r.unNumber)).toEqual(["1203", "2810"]);
  });
});