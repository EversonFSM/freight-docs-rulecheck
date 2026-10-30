import { describe, expect, it } from "vitest";
import { detectBorder, freightSuggestion, reconcileFreight } from "@/lib/borders";

describe("fronteiras e frete do CRT", () => {
  it("reconhece Uruguaiana x Paso de los Libres", () => {
    expect(detectBorder("Aduana de saída: Uruguaiana/RS").crossing?.country).toBe("AR");
  });
  it("Foz do Iguaçu com Ciudad del Este é Paraguai", () => {
    expect(detectBorder("Foz do Iguaçu - Ciudad del Este").crossing?.country).toBe("PY");
  });
  it("Corumbá é Bolívia e Chui é Uruguai", () => {
    expect(detectBorder("Corumbá MS").crossing?.country).toBe("BO");
    expect(detectBorder("Chuí").crossing?.country).toBe("UY");
  });
  it("Chile via Cristo Redentor detecta trânsito", () => {
    const b = detectBorder("Uruguaiana / Paso de los Libres / Cristo Redentor / Santiago CL");
    expect(b.transit).not.toBeNull();
    expect(b.crossing?.country).toBe("AR");
  });
  const legs = [{ description: "Caxias do Sul - Uruguaiana", value: 1000 }, { description: "Uruguaiana - Buenos Aires AR", value: 2500 }];
  it("Campo 19 igual ao trecho internacional é conforme", () => {
    const r = reconcileFreight({ legs, total: 3500, external: 2500, customs: "Uruguaiana", itinerary: null });
    expect(r.status).toBe("ok");
    expect(r.legs.map((l) => l.kind)).toEqual(["national", "international"]);
  });
  it("Campo 19 igual ao trecho até a fronteira também é conforme", () => {
    const r = reconcileFreight({ legs, total: 3500, external: 1000, customs: "Uruguaiana", itinerary: null });
    expect(r.externalStatus).toBe("ok");
    expect(r.externalDetail).toContain("até a fronteira");
  });
  it("Campo 19 sem trecho correspondente diverge", () => {
    expect(reconcileFreight({ legs, total: 3500, external: 1800, customs: "Uruguaiana", itinerary: null }).externalStatus).toBe("div");
  });
  it("soma dos trechos diferente do Campo 15 diverge", () => {
    expect(reconcileFreight({ legs, total: 4000, external: 2500, customs: "Uruguaiana", itinerary: null }).totalStatus).toBe("div");
  });
});

describe("frete a confirmar", () => {
  it("Campo 19 em trecho sem classificação fica a confirmar", () => {
    const r = reconcileFreight({ legs: [{ description: "Trecho A", value: 1000 }, { description: "Trecho B", value: 2500 }], total: 3500, external: 2500, customs: "Uruguaiana", itinerary: null });
    expect(r.externalStatus).toBe("warn");
    expect(r.status).toBe("warn");
  });
  it("trecho sem valor impede fechar a soma do Campo 15", () => {
    const r = reconcileFreight({ legs: [{ description: "Caxias do Sul - Uruguaiana", value: 1000 }, { description: "Uruguaiana - Buenos Aires AR", value: null }], total: 1000, external: 1000, customs: "Uruguaiana", itinerary: null });
    expect(r.totalStatus).toBe("warn");
    expect(r.toConfirm.length).toBeGreaterThan(0);
  });
  it("Campo 19 ausente fica a confirmar, não divergente", () => {
    const r = reconcileFreight({ legs: [{ description: "Caxias do Sul - Uruguaiana", value: 1000 }, { description: "Uruguaiana - Buenos Aires AR", value: 2500 }], total: 3500, external: null, customs: "Uruguaiana", itinerary: null });
    expect(r.status).toBe("warn");
  });
  it("divergência real continua divergente", () => {
    const r = reconcileFreight({ legs: [{ description: "Caxias do Sul - Uruguaiana", value: 1000 }, { description: "Uruguaiana - Buenos Aires AR", value: null }], total: 3500, external: 1800, customs: null, itinerary: null });
    expect(r.status).toBe("div");
  });
});

describe("valor sugerido do Campo 22", () => {
  const base = { total: 3700, external: 2500, customs: "Uruguaiana", itinerary: null, currency: "USD" };
  it("separa gastos adicionais do frete e confere a soma com o Campo 15", () => {
    const i = { ...base, legs: [{ description: "Caxias do Sul - Uruguaiana", value: 1000 }, { description: "Uruguaiana - Buenos Aires AR", value: 2500 }, { description: "Despesas aduaneiras", value: 200 }] };
    const r = reconcileFreight(i);
    expect(r.legs.map((l) => l.kind)).toEqual(["national", "international", "extra"]);
    const s = freightSuggestion(r, i);
    expect(s).toContain("Gastos adicionais (separados do frete):\n- Despesas aduaneiras: USD 200,00");
    expect(s).toContain("Subtotal do frete: USD 3.500,00");
    expect(s).toContain("Campo 15: USD 3.700,00 → confere");
  });
  it("trecho sem valor não é inventado nem calculado por diferença", () => {
    const i = { ...base, legs: [{ description: "Caxias do Sul - Uruguaiana", value: 1000 }, { description: "Uruguaiana - Buenos Aires AR", value: null }] };
    const s = freightSuggestion(reconcileFreight(i), i);
    expect(s).toContain("Uruguaiana - Buenos Aires AR: valor a confirmar com o transportador");
    expect(s).not.toContain("2.700,00");
    expect(s).toContain("Soma: a confirmar");
  });
});

describe("Campo 11 e GASTOS A FOB", () => {
  it("destino do CRT/Campo 11 classifica o trecho como internacional", () => {
    const r = reconcileFreight({ legs: [{ description: "Caxias do Sul - Uruguaiana", value: 1000 }, { description: "Frete ate Rosario", value: 2500 }], total: 3500, external: 2500, customs: "Uruguaiana", itinerary: null, destination: "Rosario, Argentina", campo11: "24 pallets" });
    expect(r.legs.map((l) => l.kind)).toEqual(["national", "international"]);
  });
  it("GASTOS A FOB é gasto adicional e entra na soma do Campo 15", () => {
    const r = reconcileFreight({ legs: [{ description: "Caxias do Sul - Uruguaiana", value: 1000 }, { description: "Uruguaiana - Buenos Aires AR", value: 2500 }, { description: "GASTOS A FOB", value: 300 }], total: 3800, external: 2500, customs: "Uruguaiana", itinerary: null });
    expect(r.legs[2]!.kind).toBe("extra");
    expect(r.totalStatus).toBe("ok");
  });
});

describe("destino Rosario/San Lorenzo - Santa Fe", () => {
  it("trecho até San Lorenzo é internacional", () => {
    const r = reconcileFreight({ legs: [{ description: "Caxias do Sul/BR - Uruguaiana/BR", value: 1000 }, { description: "Uruguaiana/BR - San Lorenzo - Santa Fe", value: 2500 }], total: 3500, external: 2500, customs: "Uruguaiana", itinerary: null, destination: "San Lorenzo - Santa Fe - Argentina" });
    expect(r.legs[1]!.kind).toBe("international");
    expect(r.status).toBe("ok");
  });
  it("trecho internacional sem o destino final Rosario fica a confirmar", () => {
    const r = reconcileFreight({ legs: [{ description: "Caxias do Sul - Uruguaiana", value: 1000 }, { description: "Uruguaiana - Paso de los Libres AR", value: 2500 }], total: 3500, external: 2500, customs: "Uruguaiana", itinerary: null, destination: "Rosario - Santa Fe - Argentina" });
    expect(r.status).toBe("warn");
    expect(r.toConfirm.join(" ")).toContain("Trecho internacional incompleto");
  });
});
