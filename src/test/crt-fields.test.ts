import { describe, it, expect } from "vitest";
import { buildCrtCoverage } from "@/lib/crt-fields";
import type { ExtractedDoc } from "@/lib/extraction-schema";
const base = { items: [], freight_legs: [], referenced_documents: [], nfe_access_keys: [] } as unknown as ExtractedDoc;
describe("cobertura dos 24 campos do CRT", () => {
  it("gera 24 cards", () => expect(buildCrtCoverage(base, [])).toHaveLength(24));
  it("remetente diferente da Invoice é Divergente", () => expect(buildCrtCoverage({ ...base, exporter: "ACME QUIMICA LTDA" }, [{ ...base, exporter: "OUTRA EMPRESA SA" }])[0]!.status).toBe("div"));
  it("campo obrigatório ausente fica Atenção, opcional em branco fica Conforme", () => {
    const c = buildCrtCoverage(base, []);
    expect(c[6]!.status).toBe("warn");
    expect(c[19]!.status).toBe("ok");
  });
  it("status da auditoria prevalece", () => expect(buildCrtCoverage({ ...base, cbm: 10 }, [], { 13: "div" })[12]!.status).toBe("div"));
});
