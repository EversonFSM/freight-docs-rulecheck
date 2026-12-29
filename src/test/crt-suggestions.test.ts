import { describe, expect, it } from "vitest";
import { buildCrtSuggestions, compareCrtHazards, hazardSuggestion } from "@/lib/crt-suggestions";
import type { ExtractedDoc, FileExtraction } from "@/lib/extraction-schema";
const doc = (data: Partial<ExtractedDoc> = {}) => ({ items: [], freight_legs: [], referenced_documents: [], nfe_access_keys: [], ...data }) as ExtractedDoc;
const file = (docType: FileExtraction["docType"], data: ExtractedDoc): FileExtraction => ({ docType, data, fileName: `${docType}.pdf` });
const suggest = (invoices: ExtractedDoc[], packings: ExtractedDoc[] = [], nfs: ExtractedDoc[] = [], crt = doc()) => buildCrtSuggestions({ crt, invoices, packings, nfs, extractions: [file("crt", crt), ...invoices.map((d) => file("invoice", d)), ...nfs.map((d) => file("nf", d))] });
describe("dados assertivos para inserir no CRT", () => {
  it("aproveita ONU 1950 e classe 2.3 explícitas mesmo quando CRT omite", () => {
    const r = suggest([doc({ items: [{ ncm: "2710.19.32", description: "294134 LOCTITE LB 8608 300ML - UNI" }] as ExtractedDoc["items"] })], [doc({ volumes: 7, packaging_description: "7 pallets" })], [doc({ un_number: "1950", risk_class: "2.3" })]);
    expect(r[11]?.value).toBe("7 volumes (7 pallets)\nNCM 2710.19.32 — 294134 LOCTITE LB 8608 300ML - UNI\nONU 1950 · Classe 2.3 — consta na NF-e nf.pdf");
  });
  it("não escolhe classe conflitante para ONU 1950", () => {
    const r = hazardSuggestion([file("nf", doc({ un_number: "1950", risk_class: "2.3" })), file("invoice", doc({ un_number: "1950", risk_class: "3" }))]);
    expect(r.value).toBe("ONU 1950");
    expect(r.note).toContain("conflitantes");
  });
  it("não interpreta RISCO 23 como classe 2.3 por inferência", () => {
    const r = hazardSuggestion([file("nf", doc({ un_number: "1950", risk_class: "23" }))]);
    expect(r.value).toBe("ONU 1950");
    expect(r.note).toContain("inválida");
  });
  it("não cria declaração para carga sem ONU ou risco", () => expect(hazardSuggestion([file("nf", doc())]).value).toBe(""));
  it("usa transportadora extraída e separa conflitos no apontamento", () => {
    expect(suggest([], [doc({ carrier: "Transportes ET" })], [], doc({ carrier: "BBM" }))[3]?.value).toBe("Transportes ET");
    const r = suggest([], [doc({ carrier: "ET" }), doc({ carrier: "BBM" })]);
    expect(r[3]?.value).toBe("—");
    expect(r[3]?.note).toContain("ET / BBM");
  });
  it("campos ausentes não recebem instruções como valor", () => {
    const r = suggest([]);
    expect(r[7]?.value).toBe("—");
    expect(r[7]?.note).toContain("confirmar");
  });
  it("Campo 22 conserva trechos e valores sem inventar desdobramentos", () => {
    const r = suggest([], [], [], doc({ freight_currency: "USD", freight_legs: [{ description: "São Paulo x Chuí", value: 1200 }, { description: "Chuí x destino", value: null }] }));
    expect(r[22]?.value).toBe("São Paulo x Chuí: USD 1.200,00\nChuí x destino");
    expect(r[22]?.note).toContain("incompletos");
  });
  it("não copia número e data da Invoice como número e emissão do CRT", () => {
    const r = suggest([doc({ doc_number: "INV-10", issue_place: "São Paulo", issue_date: "01/12/2026" })]);
    expect(r[2]?.value).toBe("—");
    expect(r[7]?.value).toBe("—");
  });
});describe("Campo 11: ONU do CRT x NF-e", () => {
  const nfs = ["932040", "932045", "932049", "932050"].map((n) => file("nf", doc({ doc_number: n, ...(n >= "932049" ? { un_number: "1133", risk_class: "3" } : {}) })));
  it("caso real: 1133 sugerida com NF-e de origem; 3082 só a confirmar", () => {
    const crt = doc({ items: [{ un_number: "3082", risk_class: "9" }, { un_number: "1133", risk_class: "3" }] as ExtractedDoc["items"] });
    const r = compareCrtHazards([file("crt", crt), ...nfs]);
    expect(r.value).toBe("ONU 1133 · Classe 3 — consta no CRT e nas NF-e 932049 e 932050");
    expect(r.note).toContain("ONU 3082 · Classe 9: declarada no Campo 11 do CRT, mas não consta em nenhuma NF-e anexada (932040 a 932050)");
    expect(r.status).toBe("ok");
    expect(buildCrtSuggestions({ crt, invoices: [], packings: [], nfs: nfs.map((f) => f.data), extractions: [file("crt", crt), ...nfs] })[11]?.value).not.toContain("3082");
  });
  it("ONU na NF-e ausente do CRT é divergente e sugerida", () => {
    const r = compareCrtHazards([file("crt", doc()), ...nfs]);
    expect(r.status).toBe("div");
    expect(r.value).toBe("ONU 1133 · Classe 3 — consta nas NF-e 932049 e 932050");
  });
});

describe("Campo 11: sugestão de volume e conteúdo", () => {
  it("sugere pallets contendo tambores, sem somar as espécies", () => {
    const pl = doc({ volumes: 24, packaging_description: "24 PALLETS · 96 TAMBORES\nEMBALAJE / PACKING: 24 PALLETS" });
    const crt = doc({ volumes: 24, packaging_description: "SON 24 PALLETS DE MADERA QUE DICEN CONTENER LOCTITE" });
    const r = buildCrtSuggestions({ crt, invoices: [], packings: [pl], nfs: [], extractions: [file("crt", crt), file("packing", pl)] });
    expect(r[11]?.value).toBe("24 volumes (24 pallets contendo 96 tambores)");
    expect(r[11]?.note).toContain("96 tambores");
  });
});


describe("Campo 17: sugestão sem duplicidade", () => {
  it("mantém FATURAS 9912163175 uma única vez quando a fatura já está citada", () => {
    const r = suggest([doc({ doc_number: "9912163175" })], [], [], doc({ referenced_documents: ["FATURAS 9912163175"] }));
    expect(r[17]?.value).toBe("FATURAS 9912163175");
  });
});
