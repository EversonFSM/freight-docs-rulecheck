import { describe, it, expect } from "vitest";
import { parseCce, cceRegistered } from "@/lib/cce";
import { runExtractionQueue } from "@/lib/extraction-queue";

const key = "43261012345678000199550010001234561000000017";
const xml = `<procEventoNFe><evento><infEvento><chNFe>${key}</chNFe><dhEvento>2026-10-30T10:00:00-03:00</dhEvento><tpEvento>110110</tpEvento><nSeqEvento>2</nSeqEvento><detEvento><descEvento>Carta de Correcao</descEvento><xCorrecao>Peso liquido correto: 1.200,00 kg &amp; volumes 24</xCorrecao></detEvento></infEvento></evento><retEvento><infEvento><cStat>135</cStat><nProt>143260000012345</nProt></infEvento></retEvento></procEventoNFe>`;

describe("CC-e", () => {
  it("recognizes event 110110 and reads the correction text", () => {
    const e = parseCce(xml)!;
    expect(e.correction).toBe("Peso liquido correto: 1.200,00 kg & volumes 24");
    expect(e.sequence).toBe(2);
    expect(e.nfNumber).toBe("123456");
    expect(e.nfSeries).toBe("1");
    expect(cceRegistered(e)).toBe(true);
  });
  it("ignores other events such as cancellation (110111)", () => {
    expect(parseCce(xml.replace("110110", "110111"))).toBeNull();
  });
  it("ignores a regular NF-e XML", () => {
    expect(parseCce(`<nfeProc><NFe><infNFe><ide><nNF>1</nNF></ide></infNFe></NFe></nfeProc>`)).toBeNull();
  });
  it("reads CC-e locally without calling the AI", async () => {
    let calls = 0;
    const file = new File([xml], "cce.xml", { type: "text/xml" });
    const r = await runExtractionQueue([{ docType: "nf", file }], { fetch: (async () => { calls++; return new Response("{}"); }) as typeof fetch });
    expect(calls).toBe(0);
    expect(r.completed[0]?.result.cce?.correction).toContain("Peso liquido");
  });
});

import { cceCorrections, cceFromExtraction, linkCce } from "@/lib/cce";
describe("CC-e: campos corrigidos e vínculo", () => {
  it("identifica campos e novos valores", () => {
    expect(cceCorrections("Peso liquido correto: 1.200,00 kg; volumes: 24")).toEqual([{ field: "Peso líquido", value: "1.200,00 kg" }, { field: "Volumes", value: "24" }]);
  });
  it("lê 'onde se lê / leia-se'", () => {
    expect(cceCorrections("Placa: onde se lê ABC1D23, leia-se XYZ9K87")).toEqual([{ field: "Placa do veículo", from: "ABC1D23", value: "XYZ9K87" }]);
  });
  it("texto sem campo identificável não é adivinhado", () => {
    expect(cceCorrections("Retificamos a nota conforme acordado")).toEqual([]);
  });
  it("CC-e em PDF vira evento e vincula por número e série", () => {
    const e = cceFromExtraction({ doc_number: "000123456", nfe_series: "001", issue_date: null, nfe_access_keys: [], cce_correction: "Volumes: 24" })!;
    expect(linkCce(e, [{ doc_number: "123456", nfe_series: "1" }]).status).toBe("ok");
    expect(linkCce(e, [{ doc_number: "999", nfe_series: "1" }]).status).toBe("div");
    expect(cceFromExtraction({ doc_number: "1", issue_date: null, nfe_access_keys: [], cce_correction: null })).toBeNull();
  });
});
