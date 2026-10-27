import { describe, expect, it } from "vitest";
import { reconcileGoodsValue } from "@/lib/goods-value";

const base = { invoiceTotal: 10000, invoiceFreight: 800, invoiceInsurance: 50, invoiceIncoterm: "CIP", campo14: 10000, campo16: 9150, campo16Incoterm: "FCA", currency: "USD" };

describe("Campo 16", () => {
  it("conforme quando igual a total − frete − seguro", () => {
    const r = reconcileGoodsValue(base);
    expect(r.status).toBe("ok");
    expect(r.expected).toBe(9150);
  });
  it("divergente com diferença no cálculo", () => {
    const r = reconcileGoodsValue({ ...base, campo16: 9000 });
    expect(r.status).toBe("div");
    expect(r.difference).toBe(-150);
  });
  it("FCA sem deduções destacadas equivale ao Campo 14", () => {
    expect(reconcileGoodsValue({ ...base, invoiceFreight: null, invoiceInsurance: null, campo16: 10000 }).status).toBe("ok");
    expect(reconcileGoodsValue({ ...base, invoiceFreight: null, invoiceInsurance: null, campo16: 9500 }).status).toBe("div");
  });
  it("FCA repetindo total bruto sem deduzir é divergente", () => {
    expect(reconcileGoodsValue({ ...base, campo16: 10000 }).status).toBe("div");
  });
});
