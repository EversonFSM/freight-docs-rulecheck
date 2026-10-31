import { describe, expect, it } from "vitest";
import { reconcileNfLink, reconcileNfQuantity } from "@/lib/nfe-link";
import type { ExtractedDoc } from "@/lib/extraction-schema";
import type { FileExtraction } from "@/lib/extraction-schema";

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

const nfFile = (number: string): FileExtraction => ({ docType: "nf", fileName: `${number}.xml`, data: d({ doc_number: number, nfe_series: "1" }) });
const dueFile = (numbers: string[]): FileExtraction => ({ docType: "due", fileName: "due.xml", data: d({ nfe_refs: numbers.map((number) => ({ number, series: "1" })) }) });

describe("quantidade independente de NF-e x DU-E", () => {
  it("quantidades iguais são conformes mesmo com vínculo divergente", () => {
    const files = [nfFile("123"), dueFile(["999"])];
    expect(reconcileNfQuantity(files)).toMatchObject({ status: "ok", attached: 1, listed: 1, difference: 0 });
    expect(reconcileNfLink([files[0]?.data ?? d({})], [files[1]?.data ?? d({})]).status).toBe("div");
  });
  it("nota extra na DU-E é divergente mesmo com todas as anexadas vinculadas", () => {
    expect(reconcileNfQuantity([nfFile("123"), dueFile(["123", "456"])] )).toMatchObject({ status: "div", attached: 1, listed: 2, difference: -1 });
  });
  it("mais anexos que notas na DU-E é divergente", () => {
    expect(reconcileNfQuantity([nfFile("123"), nfFile("456"), dueFile(["123"])] )).toMatchObject({ status: "div", difference: 1 });
  });
  it("referências repetidas em itens, texto e DU-Es não aumentam a quantidade", () => {
    const due = dueFile(["123", "000123"]);
    due.data.referenced_documents = ["NF-e 123 série 001", "NF 123"];
    expect(reconcileNfQuantity([nfFile("123"), due, dueFile(["123"])] )).toMatchObject({ status: "ok", listed: 1 });
  });
  it("mesmo número com séries distintas conta duas notas", () => {
    const due = dueFile(["123"]);
    due.data.nfe_refs?.push({ number: "123", series: "2" });
    expect(reconcileNfQuantity([nfFile("123"), due]).listed).toBe(2);
  });
  it("sem DU-E fica atenção", () => {
    expect(reconcileNfQuantity([nfFile("123")])).toMatchObject({ status: "warn", listed: null });
  });
  it("sem referências legíveis não presume zero", () => {
    expect(reconcileNfQuantity([nfFile("123"), dueFile([])])).toMatchObject({ status: "warn", listed: null });
  });
  it("sem anexos fica atenção", () => {
    expect(reconcileNfQuantity([dueFile(["123"])])).toMatchObject({ status: "warn", attached: 0, listed: 1 });
  });
  it("exclui CC-e dos anexos", () => {
    const cce = { ...nfFile("123"), cce: { correction: "Correção" } as NonNullable<FileExtraction["cce"]> };
    expect(reconcileNfQuantity([nfFile("123"), cce, dueFile(["123"])], { nf: 2, due: 1 })).toMatchObject({ status: "ok", attached: 1, listed: 1 });
  });
  it("NF pendente ou falha mantém total anexado e exige atenção", () => {
    expect(reconcileNfQuantity([nfFile("123"), dueFile(["123"])], { nf: 2, due: 1 })).toMatchObject({ status: "warn", attached: 2, difference: null });
  });
  it("DU-E pendente ou falha não aprova uma lista parcial", () => {
    expect(reconcileNfQuantity([nfFile("123"), dueFile(["123"])], { nf: 1, due: 2 }).status).toBe("warn");
  });
});
