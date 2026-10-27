import { describe, expect, it } from "vitest";
import { detectBorder, reconcileFreight } from "@/lib/borders";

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
