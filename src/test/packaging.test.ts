import { describe, expect, it } from "vitest";
import { reconcilePackaging, parsePackageText } from "@/lib/packaging";
import type { ExtractedDoc } from "@/lib/extraction-schema";

const doc = (p: Partial<ExtractedDoc>) => ({ items: [], packages: [], ...p }) as unknown as ExtractedDoc;

describe("conferência de espécie das embalagens", () => {
  it("CRT que generaliza 18 pallets + 6 IBCs como 24 pallets gera divergência", () => {
    const pl = doc({ volumes: 24, packages: [{ kind: "pallet", quantity: 18, description: null }, { kind: "IBC", quantity: 6, description: null }] });
    const crt = doc({ volumes: 24, packaging_description: "24 pallets de madeira" });
    const r = reconcilePackaging([pl], crt);
    expect(r.status).toBe("div");
    expect(r.detail).toContain("18 pallets e 6 IBCs");
  });
  it("unidades soltas omitidas no CRT geram divergência", () => {
    const pl = doc({ volumes: 26, packaging_description: "24 pallets e 2 caixas soltas" });
    expect(reconcilePackaging([pl], doc({ volumes: 24, packaging_description: "24 pallets" })).status).toBe("div");
  });
  it("composição igual fica aprovada", () => {
    expect(reconcilePackaging([doc({ packaging_description: "18 pallets e 6 IBCs" })], doc({ packaging_description: "18 pallets de madeira, 6 IBCs" })).status).toBe("ok");
  });
  it("espécie ausente fica em atenção", () => {
    expect(reconcilePackaging([doc({})], doc({ packaging_description: "24 pallets" })).status).toBe("warn");
  });
  it("lê quantidades do texto e reconhece racks e pacotes", () => {
    expect(parsePackageText("20 caixas")).toEqual({ box: 20 });
    expect(parsePackageText("3 racks e 5 pacotes")).toEqual({ rack: 3, parcel: 5 });
    expect(parsePackageText("2 skids, 4 latas e 5 baldes")).toEqual({ skid: 2, can: 4, bucket: 5 });
  });
  it("24 pallets contendo 96 tambores fica conforme com nota", () => {
    const pl = doc({ volumes: 24, packaging_description: "24 PALLETS · 96 TAMBORES\nEMBALAJE / PACKING: 24 PALLETS" });
    const crt = doc({ volumes: 24, packaging_description: "SON 24 PALLETS DE MADERA QUE DICEN CONTENER LOCTITE" });
    const r = reconcilePackaging([pl], crt);
    expect(r.status).toBe("ok");
    expect(r.detail).toContain("Conforme com nota");
    expect(r.suggested).toBe("24 pallets contendo 96 tambores");
    expect(r.note).toContain("96 tambores");
  });
  it("usa o total do Packing List quando as espécies vêm em lista separada", () => {
    const pl = doc({ volumes: 24, packaging_description: "24 pallets", packages: [{ kind: "pallet", quantity: 24, description: null }, { kind: "tambor", quantity: 96, description: null }] });
    const r = reconcilePackaging([pl], doc({ volumes: 24, packaging_description: "24 pallets" }));
    expect(r.status).toBe("ok");
    expect(r.suggested).toBe("24 pallets contendo 96 tambores");
  });
  it("racks com pacotes internos não são espécies somadas", () => {
    const pl = doc({ volumes: 10, packaging_description: "10 racks · 40 pacotes" });
    const r = reconcilePackaging([pl], doc({ volumes: 10, packaging_description: "10 racks" }));
    expect(r.status).toBe("ok");
    expect(r.suggested).toBe("10 racks contendo 40 pacotes");
  });
  it("pallets com caixas internas ficam conformes com nota", () => {
    const pl = doc({ volumes: 12, packaging_description: "12 pallets e 48 caixas" });
    const r = reconcilePackaging([pl], doc({ volumes: 12, packaging_description: "12 pallets" }));
    expect(r.status).toBe("ok");
    expect(r.suggested).toBe("12 pallets contendo 48 caixas");
  });
  it("caixas soltas podem ser os próprios volumes", () => {
    const pl = doc({ volumes: 30, packaging_description: "30 caixas" });
    const r = reconcilePackaging([pl], doc({ volumes: 30, packaging_description: "30 caixas" }));
    expect(r.status).toBe("ok");
    expect(r.suggested).toBe("30 caixas");
  });
  it("quantidade de volumes externos diferente continua divergente", () => {
    const pl = doc({ volumes: 24, packaging_description: "24 pallets · 96 tambores" });
    expect(reconcilePackaging([pl], doc({ volumes: 23, packaging_description: "23 pallets" })).status).toBe("div");
  });
  it("relação indeterminada entre volume e conteúdo fica em atenção", () => {
    const pl = doc({ packaging_description: "10 pallets e 20 tambores" });
    const r = reconcilePackaging([pl], doc({ packaging_description: "10 pallets" }));
    expect(r.status).toBe("warn");
    expect(r.detail).toContain("Não foi possível determinar");
  });
});
