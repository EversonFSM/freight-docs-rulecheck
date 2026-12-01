import { describe, expect, it } from "vitest";
import { crossCrtMic, crossPermisoInvoice } from "@/lib/import-checks";
import type { ExtractedDoc } from "@/lib/extraction-schema";

const doc = (p: Partial<ExtractedDoc>) => ({ referenced_documents: [], items: [], ...p }) as unknown as ExtractedDoc;
const st = (cs: { title: string; status: string }[], t: string) => cs.find((c) => c.title === t)?.status;

describe("CRT x MIC", () => {
  const crt = doc({ doc_number: "AR123", carrier: "Trans Sul Ltda", vehicle_plate: "ABC1D23 / XYZ9F87", gross_weight_kg: 1000, volumes: 10, currency: "USD", total_value: 5000 });
  it("conforms when MIC declares DOL and CRT declares USD", () => {
    expect(st(crossCrtMic(crt, doc({ currency: "DOL", total_value: 5000 })), "Valor da mercadoria CRT x MIC")).toBe("ok");
  });
  it("conforms when MIC mirrors the CRT", () => {
    const r = crossCrtMic(crt, doc({ referenced_documents: ["CRT AR123"], carrier: "TRANS SUL LTDA", vehicle_plate: "ABC-1D23 XYZ-9F87", gross_weight_kg: 1000, volumes: 10, currency: "US$", total_value: 5000 }));
    expect(st(r, "Número do CRT citado no MIC")).toBe("ok");
    expect(st(r, "Placas do veículo CRT x MIC")).toBe("ok");
    expect(st(r, "Peso bruto CRT x MIC")).toBe("ok");
    expect(st(r, "Valor da mercadoria CRT x MIC")).toBe("ok");
  });
  it("flags wrong plate, weight and missing CRT number", () => {
    const r = crossCrtMic(crt, doc({ referenced_documents: ["CRT AR999"], vehicle_plate: "ABC1D23 QQQ1A11", gross_weight_kg: 1100 }));
    expect(st(r, "Número do CRT citado no MIC")).toBe("div");
    expect(st(r, "Placas do veículo CRT x MIC")).toBe("div");
    expect(st(r, "Peso bruto CRT x MIC")).toBe("div");
    expect(st(r, "Volumes CRT x MIC")).toBe("warn");
  });
});

describe("Permiso x Fatura", () => {
  const inv = [doc({ doc_number: "0001-00012", total_value: 3000, currency: "USD", incoterm: "FCA", exporter: "Acme SA", net_weight_kg: 500 })];
  it("conforms when values match", () => {
    const r = crossPermisoInvoice(doc({ referenced_documents: ["Factura 0001-00012"], total_value: 3000, currency: "U$S", incoterm: "FCA", exporter: "ACME S.A.", net_weight_kg: 500 }), inv);
    expect(r.every((c) => c.status === "ok")).toBe(true);
  });
  it("flags value and incoterm divergence and uncited invoice", () => {
    const r = crossPermisoInvoice(doc({ total_value: 2800, currency: "USD", incoterm: "FOB" }), inv);
    expect(st(r, "Faturas citadas no Permiso")).toBe("div");
    expect(st(r, "Valor Permiso x Fatura")).toBe("div");
    expect(st(r, "Incoterm Permiso x Fatura")).toBe("div");
  });
});

describe("CRT Campo 14 CIP x MIC Campos 27 + 28 + 29", () => {
  const crt = doc({ incoterm: "CIP Buenos Aires", currency: "USD", total_value: 5850 });
  const mic = doc({ currency: "DOL", total_value: 5000, freight_value: 800, freight_currency: "USD", insurance_value: 50 });
  const value = (c = crt, m = mic) => crossCrtMic(c, m).find((r) => r.title === "Valor da mercadoria CRT x MIC");
  it("confere CIP 5850 com FOB 5000 + frete 800 + seguro 50", () => {
    expect(value()?.status).toBe("ok");
    expect(value()?.calculation).toContain("USD 5.000,00");
    expect(value()?.calculation).toContain("USD 800,00");
    expect(value()?.calculation).toContain("USD 50,00 = USD 5.850,00");
  });
  it("detecta Campo 14 que repete FOB sem frete e seguro", () => {
    expect(value(doc({ ...crt, total_value: 5000 }))?.status).toBe("div");
    expect(value(doc({ ...crt, total_value: 5000 }))?.calculation).toContain("USD -850,00");
  });
  it.each(["total_value", "freight_value", "insurance_value"] as const)("não presume zero para %s ausente", (key) => {
    expect(value(crt, doc({ ...mic, [key]: null }))?.status).toBe("warn");
  });
  it("aceita frete e seguro explicitamente zerados", () => {
    expect(value(doc({ ...crt, total_value: 5000 }), doc({ ...mic, freight_value: 0, insurance_value: 0 }))?.status).toBe("ok");
  });
  it.each([null, "EUR"])("não soma FOB com moeda %s aos custos em USD", (currency) => {
    expect(value(crt, doc({ ...mic, currency }))?.status).toBe("warn");
  });
  it("não compara soma USD com CRT em outra moeda", () => {
    expect(value(doc({ ...crt, currency: "BRL" }))?.status).toBe("warn");
  });
  it("não soma os custos quando o CRT não é CIP", () => {
    expect(value(doc({ ...crt, incoterm: "FOB", total_value: 5000 }))?.status).toBe("ok");
    expect(value(doc({ ...crt, incoterm: "FOB" }))?.status).toBe("div");
  });
});
