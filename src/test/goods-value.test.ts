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

import { campo14Equation, campo16Equation, fobFcaNotice } from "@/lib/goods-value";
describe("Equações e FOB x FCA", () => {
  it("Campo 16 mostra a equação completa", () => {
    expect(campo16Equation(base)).toBe("Invoice USD 10.000,00 − frete USD 800,00 − seguro USD 50,00 = USD 9.150,00 → Campo 16 USD 9.150,00 (diferença USD 0,00)");
  });
  it("Campo 14 soma as invoices", () => {
    expect(campo14Equation([{ doc_number: "A", total_value: 6000 }, { doc_number: "B", total_value: 4000 }], 9900, "USD")).toBe("A 6.000,00 + B 4.000,00 = USD 10.000,00 → Campo 14 USD 9.900,00 (diferença USD -100,00)");
  });
  it("alerta FOB x FCA só quando ambos aparecem", () => {
    expect(fobFcaNotice(["FOB", "fca"])).not.toBeNull();
    expect(fobFcaNotice(["FCA", "CIP"])).toBeNull();
  });
});

describe("Campo 16 com Campo 14 divergente", () => {
  it("sugere o total das Invoices, não o Campo 14 errado", () => {
    const r = reconcileGoodsValue({ invoiceTotal: 46695.75, invoiceFreight: null, invoiceInsurance: null, invoiceIncoterm: "FCA", campo14: 48890.12, campo16: 48890.12, campo16Incoterm: "FCA", currency: "USD" });
    expect(r.status).toBe("div");
    expect(r.expected).toBe(46695.75);
  });
});

import { checkCampo14 } from "@/lib/goods-value";
describe("Campo 14 com Incoterm líquido", () => {
  const b = { invoiceTotal: 215935.37, invoiceFreight: 4000, invoiceInsurance: 297.45, campo14: 211637.92, campo14Incoterm: "FCA" };
  it("FCA igual à Invoice CIP menos frete e seguro é conforme", () => expect(checkCampo14(b).status).toBe("ok"));
  it("CIP com valor líquido é divergente", () => expect(checkCampo14({ ...b, campo14Incoterm: "CIP" }).status).toBe("div"));
});

import { incotermAgreement } from "@/lib/goods-value";
describe("Incoterm FCA no Campo 14 x CIP na Invoice", () => {
  it("compatível quando a memória de cálculo confere", () => expect(incotermAgreement(["CIP", "FCA"], "FCA", true)).toBe("ok"));
  it("divergente quando o cálculo não confere", () => expect(incotermAgreement(["CIP", "FCA"], "FCA", false)).toBe("div"));
  it("outro Incoterm diferente continua divergente", () => expect(incotermAgreement(["CIP", "FCA", "DAP"], "FCA", true)).toBe("div"));
});
