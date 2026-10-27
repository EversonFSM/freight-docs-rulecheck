import { describe, expect, it } from "vitest";
import { reconcileNfLink } from "@/lib/nfe-link";
import type { ExtractedDoc } from "@/lib/extraction-schema";

const d = (p: Partial<ExtractedDoc>) => ({ items: [], referenced_documents: [], nfe_access_keys: [], nfe_refs: [], ...p }) as unknown as ExtractedDoc;

describe("vínculo NF-e x DU-E por número e série", () => {
  it("todas as NF-e na DU-E é conforme, sem chave de acesso", () => {
    const r = reconcileNfLink([d({ doc_number: "000123456", nfe_series: "1" })], [d({ nfe_refs: [{ number: "123456", series: "001" }] })]);
    expect(r.status).toBe("ok");
    expect(r.detail).toContain("NF 123456 (Série 1)");
  });
  it("NF-e ausente da DU-E é divergente", () => {
    const r = reconcileNfLink([d({ doc_number: "123456", nfe_series: "1" }), d({ doc_number: "777", nfe_series: "1" })], [d({ nfe_refs: [{ number: "123456", series: "1" }] })]);
    expect(r.status).toBe("div");
    expect(r.missing[0]?.number).toBe("777");
  });
  it("série diferente é divergente", () => {
    expect(reconcileNfLink([d({ doc_number: "123456", nfe_series: "2" })], [d({ nfe_refs: [{ number: "123456", series: "1" }] })]).status).toBe("div");
  });
  it("lê NF citada em texto da DU-E", () => {
    expect(reconcileNfLink([d({ doc_number: "123456", nfe_series: "1" })], [d({ referenced_documents: ["NF-e 123456 série 1"] })]).status).toBe("ok");
  });
  it("sem DU-E é atenção", () => {
    expect(reconcileNfLink([d({ doc_number: "1" })], []).status).toBe("warn");
  });
});
