import { describe, expect, it } from "vitest";
import { parseNfText, reconcileNfLink, reconcileNfQuantity, reconcileNfDuplicates, deduplicateNfDocs } from "@/lib/nfe-link";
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

describe("NF-e duplicadas por número e série", () => {
  it("normaliza número/série e identifica a nota repetida nos arquivos", () => {
    const copy = { ...nfFile("000.123"), fileName: "copia.pdf", data: d({ doc_number: "000.123", nfe_series: "001" }) };
    const r = reconcileNfDuplicates([nfFile("123"), copy]);
    expect(r.status).toBe("warn");
    expect(r.excluded).toBe(1);
    expect(r.duplicates[0]).toMatchObject({ ref: { number: "123", series: "1" }, files: ["123.xml", "copia.pdf"] });
  });
  it("não soma o valor da NF-e repetida", () => {
    const docs = [d({ doc_number: "123", nfe_series: "1", total_value_brl: 1000, total_value: 1000 }), d({ doc_number: "123", nfe_series: "1", total_value_brl: 1000, total_value: 1000 }), d({ doc_number: "456", nfe_series: "1", total_value_brl: 500, total_value: 500 })];
    const r = deduplicateNfDocs(docs);
    expect(r.unique.reduce((s, doc) => s + (doc.total_value_brl ?? 0), 0)).toBe(1500);
    expect(r.unique.reduce((s, doc) => s + (doc.total_value ?? 0), 0)).toBe(1500);
  });
  it("quantidade e vínculo ignoram duplicatas", () => {
    const files = [nfFile("123"), nfFile("123"), dueFile(["123"])];
    expect(reconcileNfQuantity(files, { nf: 2, due: 1 })).toMatchObject({ status: "ok", attached: 1, listed: 1, difference: 0 });
    expect(reconcileNfLink(files.slice(0, 2).map((e) => e.data), [files[2]?.data ?? d({})]).found).toHaveLength(1);
  });
  it("séries distintas não são duplicatas", () => {
    const r = deduplicateNfDocs([d({ doc_number: "123", nfe_series: "1" }), d({ doc_number: "123", nfe_series: "2" })]);
    expect(r.excluded).toBe(0);
    expect(r.unique).toHaveLength(2);
  });
  it("sem número ou série não presume duplicidade", () => {
    const r = deduplicateNfDocs([d({ doc_number: "123" }), d({ doc_number: "123" }), d({ nfe_series: "1" }), d({ nfe_series: "1" })]);
    expect(r.excluded).toBe(0);
    expect(r.unique).toHaveLength(4);
  });
  it("CC-e não cria alerta de NF-e repetida", () => {
    const cce = { ...nfFile("123"), cce: { correction: "Correção" } as NonNullable<FileExtraction["cce"]> };
    expect(reconcileNfDuplicates([nfFile("123"), cce]).excluded).toBe(0);
  });
  it("três cópias excluem duas e mantêm a primeira ocorrência", () => {
    const docs = [d({ doc_number: "123", nfe_series: "0", total_value: 100 }), d({ doc_number: "123", nfe_series: "000", total_value: 200 }), d({ doc_number: "123", nfe_series: "0", total_value: 300 })];
    expect(deduplicateNfDocs(docs)).toMatchObject({ excluded: 2, unique: [docs[0]] });
  });
  it("duplicidade não esconde arquivo ainda pendente", () => {
    expect(reconcileNfQuantity([nfFile("123"), nfFile("123"), dueFile(["123"])], { nf: 3, due: 1 })).toMatchObject({ status: "warn", attached: 2, difference: null });
  });
});

describe("padrão Siscomex Série/Número", () => {
  it("lê 010/000381511 como série 10, número 381511", () => {
    expect(parseNfText("Série/Número 010/000381511")).toEqual([{ number: "381511", series: "10" }]);
  });
  it("lista estruturada prevalece sobre texto livre e não cria nota fantasma", () => {
    const due = dueFile(["381511"]);
    due.data.nfe_refs = [{ number: "000381511", series: "010" }];
    due.data.referenced_documents = ["010/000381511", "NF 10/381511"];
    const nf: FileExtraction = { docType: "nf", fileName: "nf.pdf", data: d({ doc_number: "000.381.511", nfe_series: "10" }) };
    expect(reconcileNfQuantity([nf, due])).toMatchObject({ status: "ok", attached: 1, listed: 1 });
    expect(reconcileNfLink([nf.data], [due.data]).status).toBe("ok");
  });
  it("só texto Siscomex conta uma nota", () => {
    const due = dueFile([]);
    due.data.referenced_documents = ["010/000381511"];
    const nf: FileExtraction = { docType: "nf", fileName: "nf.pdf", data: d({ doc_number: "381511", nfe_series: "10" }) };
    expect(reconcileNfQuantity([nf, due])).toMatchObject({ status: "ok", listed: 1 });
  });
});
