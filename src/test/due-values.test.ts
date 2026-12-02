import { describe, expect, it } from "vitest";
import { reconcileDueValues, type DueValueInput } from "@/lib/goods-value";
import { buildRectificationDraft } from "@/lib/rectification-draft";

const base: DueValueInput = {
  vmcv: 10000, vmle: 9150, invoiceTotal: 10000, invoiceFreight: 800, invoiceInsurance: 50,
  invoiceIncoterms: ["CIP"], campo14: 10000, campo16: 9150,
  crtFreight: 800, crtInsurance: 50, currency: "USD",
};

describe("DU-E: VMCV, VMLE e deduções", () => {
  it("VMCV confere com Invoice e Campo 14", () => {
    expect(reconcileDueValues(base).vmcv.status).toBe("ok");
    expect(reconcileDueValues({ ...base, vmcv: 10200 }).vmcv.difference).toBe(200);
    expect(reconcileDueValues({ ...base, vmcv: 10200 }).vmcv.status).toBe("div");
  });
  it("VMCV detecta divergência exclusiva no Campo 14", () => {
    expect(reconcileDueValues({ ...base, campo14: 9800 }).vmcv.status).toBe("div");
  });
  it("VMLE compara com total menos frete e seguro", () => {
    const r = reconcileDueValues(base);
    expect(r.invoiceNet).toBe(9150);
    expect(r.vmle.status).toBe("ok");
    expect(reconcileDueValues({ ...base, vmle: 9000 }).vmle.difference).toBe(-150);
    expect(reconcileDueValues({ ...base, vmle: 9000 }).vmle.status).toBe("div");
  });
  it("VMLE detecta divergência exclusiva no Campo 16", () => {
    expect(reconcileDueValues({ ...base, campo16: 9000 }).vmle.status).toBe("div");
  });
  it("deduções 10000 menos 9150 conferem com 800 de frete e 50 de seguro", () => {
    const r = reconcileDueValues(base);
    expect(r.actualDeductions).toBe(850);
    expect(r.invoiceDeductions).toBe(850);
    expect(r.deductions.status).toBe("ok");
  });
  it("deduções detectam diferença da Invoice mesmo com totais igualmente deslocados", () => {
    const r = reconcileDueValues({ ...base, vmcv: 10200, vmle: 9150 });
    expect(r.deductions.difference).toBe(200);
    expect(r.deductions.status).toBe("div");
  });
  it("deduções detectam diferença exclusiva no frete/seguro do CRT", () => {
    expect(reconcileDueValues({ ...base, crtFreight: 1000 }).deductions.status).toBe("div");
  });
  it("FCA sem encargos destacados permite valor líquido igual ao total", () => {
    const r = reconcileDueValues({ ...base, vmle: 10000, campo16: 10000, invoiceIncoterms: ["FCA"], invoiceFreight: null, invoiceInsurance: null, crtFreight: 0, crtInsurance: 0 });
    expect(r.invoiceNet).toBe(10000);
    expect(r.vmle.status).toBe("ok");
    expect(r.deductions.status).toBe("ok");
  });
  it("CIP sem frete/seguro destacados não presume dedução zero", () => {
    const r = reconcileDueValues({ ...base, invoiceFreight: null, invoiceInsurance: null });
    expect(r.invoiceNet).toBeNull();
    expect(r.vmle.status).toBe("warn");
    expect(r.deductions.status).toBe("warn");
  });
  it("VMCV igual ao VMLE sem frete/seguro destacados é conforme", () => {
    const r = reconcileDueValues({ ...base, vmle: 10000, campo16: 10000, invoiceFreight: null, invoiceInsurance: null, crtFreight: null, crtInsurance: null });
    expect(r.invoiceNet).toBe(10000);
    expect(r.vmle.status).toBe("ok");
    expect(r.deductions.status).toBe("ok");
  });
  it("VMCV igual ao VMLE sem CRT mantém VMLE e deduções conformes", () => {
    const r = reconcileDueValues({ ...base, vmle: 10000, campo14: null, campo16: null, invoiceFreight: null, invoiceInsurance: null, crtFreight: null, crtInsurance: null });
    expect(r.vmle.status).toBe("ok");
    expect(r.deductions.status).toBe("ok");
  });
  it("VMLE ausente permanece não verificado", () => {
    const r = reconcileDueValues({ ...base, vmle: null });
    expect(r.actualDeductions).toBeNull();
    expect(r.vmle.status).toBe("warn");
    expect(r.deductions.status).toBe("warn");
  });
  it("CRT ausente não oculta divergência da Invoice", () => {
    expect(reconcileDueValues({ ...base, campo14: null, campo16: null }).vmcv.status).toBe("ok");
    expect(reconcileDueValues({ ...base, campo14: null, campo16: null, vmcv: 11000 }).vmcv.status).toBe("div");
  });
  it("VMCV e VMLE em USD conferem sem campos opcionais do CRT", () => {
    const r = reconcileDueValues({ ...base, dueCurrency: "USD", invoiceCurrencies: ["USD"], campo14: null, campo16: null, campo14Currency: null, campo16Currency: null });
    expect(r.vmcv.status).toBe("ok");
    expect(r.vmle.status).toBe("ok");
    expect(r.vmcv.expected).toBe(10000);
    expect(r.vmle.expected).toBe(9150);
  });
  it("campos monetários em USD conferem independentemente da moeda do frete", () => {
    const r = reconcileDueValues({ ...base, dueCurrency: "USD", invoiceCurrencies: ["USD"], campo14Currency: "USD", campo16Currency: "USD", crtCurrency: "BRL" });
    expect(r.vmcv.status).toBe("ok");
    expect(r.vmle.status).toBe("ok");
    expect(r.deductions.status).toBe("warn");
  });
  it("valor igual com moeda ausente não é confirmado em USD", () => {
    const r = reconcileDueValues({ ...base, dueCurrency: null });
    expect(r.vmcv.status).toBe("warn");
    expect(r.vmle.status).toBe("warn");
  });
  it("USD na Invoice não mascara moeda diferente nos campos do CRT", () => {
    const r = reconcileDueValues({ ...base, dueCurrency: "USD", campo14Currency: "BRL", campo16Currency: "BRL" });
    expect(r.vmcv.status).toBe("warn");
    expect(r.vmle.status).toBe("warn");
  });
  it("referência incompleta da Invoice mantém VMCV e VMLE em atenção", () => {
    const r = reconcileDueValues({ ...base, invoiceTotal: null });
    expect(r.vmcv.status).toBe("warn");
    expect(r.vmle.status).toBe("warn");
  });
  it("encargos do CRT não destacados deixam deduções em atenção", () => {
    expect(reconcileDueValues({ ...base, crtFreight: null, crtInsurance: null }).deductions.status).toBe("warn");
  });
  it("moedas diferentes não são comparadas sem conversão", () => {
    const r = reconcileDueValues({ ...base, dueCurrency: "BRL" });
    expect(r.vmcv.status).toBe("warn");
    expect(r.vmle.status).toBe("warn");
    expect(r.deductions.status).toBe("warn");
  });
  it("VMLE superior ao VMCV indica deduções negativas divergentes", () => {
    const r = reconcileDueValues({ ...base, vmle: 11000 });
    expect(r.actualDeductions).toBe(-1000);
    expect(r.deductions.status).toBe("div");
  });
  it("a minuta inclui os dois valores monetários divergentes e exclui os conformes", () => {
    const r = reconcileDueValues({ ...base, vmcv: 11000, vmle: 9000 });
    const fields = [r.vmcv, r.vmle].map((v, index) => ({ campo: index + 1, label: index === 0 ? "DU-E — VMCV" : "DU-E — VMLE", nome: "Valor", atual: String(v.actual), sugerido: String(v.expected), motivo: v.detail, status: v.status }));
    const text = buildRectificationDraft({ crtNumber: "1", dueNumber: "2", title: "Carga", fields: [], dueFields: fields });
    expect(text).toContain("11000");
    expect(text).toContain("9150");
    const good = reconcileDueValues(base);
    expect(buildRectificationDraft({ crtNumber: "1", dueNumber: "2", title: "Carga", fields: [], dueFields: [{ ...fields[0], campo: 1, nome: "Valor", atual: "10000", sugerido: "10000", motivo: good.vmcv.detail, status: good.vmcv.status }] })).not.toContain("ITENS A RETIFICAR");
  });
});
import { normalizeCurrency, currencyAgreement } from "@/lib/goods-value";
describe("Normalização de moeda", () => {
  it("DOL equivale a USD sem alterar outras moedas", () => {
    expect(normalizeCurrency("DOL")).toBe("USD");
    expect(normalizeCurrency(" dol ")).toBe("USD");
    expect(currencyAgreement(["DOL", "USD", "US$", "U$S"])).toBe("ok");
    expect(currencyAgreement(["DOL", "EUR"])).toBe("div");
  });
  it("US$, U$S e USD são a mesma moeda", () => {
    expect(["US$", "U$S", "usd", "U$"].map(normalizeCurrency)).toEqual(["USD", "USD", "USD", "USD"]);
    expect(currencyAgreement(["US$", "U$S", "USD"])).toBe("ok");
  });
  it("VMCV confere com Invoice em US$ e DU-E em USD", () => {
    expect(reconcileDueValues({ ...base, invoiceCurrencies: ["US$"], dueCurrency: "U$S", campo14Currency: "USD", campo16Currency: "US$", crtCurrency: "USD" }).vmcv.status).toBe("ok");
  });
  it("moedas realmente diferentes continuam divergentes", () => {
    expect(currencyAgreement(["USD", "EUR"])).toBe("div");
  });
});
describe("VMCV/VMLE nos Campos 14 ou 16", () => {
  it("reconhece VMLE no Campo 14 e VMCV no Campo 16", () => {
    const r = reconcileDueValues({ ...base, campo14: 9150, campo16: 10000 });
    expect(r.vmcv.status).toBe("ok");
    expect(r.vmle.status).toBe("ok");
    expect(r.deductions.status).toBe("ok");
  });
  it("frete + seguro do CRT diferente de Campo 14 − Campo 16 diverge", () => {
    const r = reconcileDueValues({ ...base, vmle: 9150, crtFreight: 700, crtInsurance: 50 });
    expect(r.deductions.status).toBe("div");
    expect(r.deductions.detail).toContain("Campo 14 − Campo 16");
  });
});
