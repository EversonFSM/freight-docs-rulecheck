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
  it("tambores omitidos no CRT geram divergência", () => {
    expect(reconcilePackaging([doc({ packaging_description: "10 tambores e 2 pallets" })], doc({ packaging_description: "12 volumes" })).status).toBe("div");
  });
  it("composição igual fica aprovada", () => {
    expect(reconcilePackaging([doc({ packaging_description: "18 pallets e 6 IBCs" })], doc({ packaging_description: "18 pallets de madeira, 6 IBCs" })).status).toBe("ok");
  });
  it("espécie ausente fica em atenção", () => {
    expect(reconcilePackaging([doc({})], doc({ packaging_description: "24 pallets" })).status).toBe("warn");
  });
  it("lê quantidades do texto", () => {
    expect(parsePackageText("20 caixas")).toEqual({ box: 20 });
  });
});
