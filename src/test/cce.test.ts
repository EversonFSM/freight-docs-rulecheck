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
