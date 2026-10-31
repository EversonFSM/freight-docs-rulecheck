import { describe, expect, it } from "vitest";
import { checkItemDescription } from "@/lib/item-descriptions";

describe("descrição da mercadoria: Campo 11 x Invoice/NF-e", () => {
  it("denominação comercial diferente sob o mesmo NCM é divergente", () => {
    const r = checkItemDescription({ crt: "PA CERAMICOL AUTOBRILHO ROJO 750ML 12", invoice: "PA BLEM CERÁMICOS INC BT 750 ML 12", nf: "PA BLEM CERÁMICOS INC BT 750 ML 12" });
    expect(r.status).toBe("div");
    expect(r.commercial).toBe("PA BLEM CERÁMICOS INC BT 750 ML 12");
    expect(r.crt).toBe("PA CERAMICOL AUTOBRILHO ROJO 750ML 12");
  });
  it("diferenças só de acento, caixa e espaço são conformes", () => {
    expect(checkItemDescription({ crt: "pa blem ceramicos inc bt 750ml 12", invoice: "PA BLEM CERÁMICOS INC BT 750 ML 12" }).status).toBe("ok");
  });
  it("usa a NF-e quando não há Invoice", () => {
    const r = checkItemDescription({ crt: "PA CERAMICOL ROJO", nf: "PA BLEM CERAMICOS" });
    expect(r.status).toBe("div");
    expect(r.source).toBe("nf");
  });
  it("sem descrição no CRT fica atenção", () => {
    expect(checkItemDescription({ crt: null, invoice: "PA BLEM" }).status).toBe("warn");
  });
});
