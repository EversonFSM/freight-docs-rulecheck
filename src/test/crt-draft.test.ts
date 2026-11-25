import { describe, it, expect } from "vitest";
import { cleanDescription, groupByNcm, buildCrtDraft, crtDraftText, freightPaymentFor, TO_FILL } from "@/lib/crt-draft";
import type { ExtractedDoc } from "@/lib/extraction-schema";
const base = { items: [], freight_legs: [], referenced_documents: [], nfe_access_keys: [] } as unknown as ExtractedDoc;
const inv = { ...base, doc_number: "INV-1", exporter: "ACME LTDA", importer: "COIMFER SA", incoterm: "FCA", currency: "USD", total_value: 10000, freight_value: 500, insurance_value: 100 };
const pl = { ...base, doc_number: "PL-1", carrier: "TRANS SUL", gross_weight_kg: 727, net_weight_kg: 598.388, volumes: 4, cbm: 2.905 };
const nf = { ...base, doc_number: "381511", nfe_series: "10" };
const get = (c: number, d = buildCrtDraft({ invoices: [inv], packings: [pl], nfs: [nf] })) => d.find((f) => f.campo === c)!;
describe("draft do CRT", () => {
  it("Campo 14 usa total das Invoices com Incoterm e moeda", () => expect(get(14).valor).toBe("FCA USD 10.000,00"));
  it("Campo 16 desconta frete e seguro", () => expect(get(16).valor).toContain("FCA USD 9.400,00"));
  it("Campo 12 soma pesos do PL", () => expect(get(12).valor).toBe("P.B. 727,000 kg · P.L. 598,388 kg"));
  it("Campo 17 lista Invoice, PL e NF-e", () => expect(get(17).valor).toBe("Commercial Invoice INV-1, Packing List PL-1, NF 381511 (Série 10)"));
  it("FCA gera frete collect", () => expect(freightPaymentFor("FCA")).toBe("collect"));
  it("não inventa valor de frete", () => expect(get(19).status).toBe("warn"));
  it("Incoterm em conflito fica a completar", () => {
    const d = buildCrtDraft({ invoices: [inv, { ...inv, incoterm: "CPT" }], packings: [pl], nfs: [] });
    expect(get(14, d).status).toBe("warn");
  });
  it("sem PL os pesos ficam a preencher", () => expect(get(12, buildCrtDraft({ invoices: [inv], packings: [], nfs: [] })).valor).toBe(TO_FILL));
  it("texto contém os campos", () => expect(crtDraftText(buildCrtDraft({ invoices: [inv], packings: [pl], nfs: [] }), "x")).toContain("CAMPO 14 — Valor e moeda"));
  it("Campo 2 a confirmar pelo transportador", () => expect(get(2).valor).toBe("A Confirmar (atribuído pelo transportador no momento da emissão)"));
  it("Campo 5 sugere o destinatário", () => expect(get(5).valor).toBe("COIMFER SA · A Confirmar (mesmo do Campo 4 ou À Ordem)"));
  it("Campo 5 usa consignatário extraído", () => expect(get(5, buildCrtDraft({ invoices: [{ ...inv, consignee: "BANCO X" }], packings: [pl], nfs: [] })).valor).toBe("BANCO X"));
  it("Campo 6 sem notificado fica a confirmar", () => expect(get(6).valor).toBe("A Confirmar (Destinatário ou Despachante Aduaneiro no destino)"));
  it("Campo 9 traz prazo a confirmar", () => expect(get(9, buildCrtDraft({ invoices: [{ ...inv, destination: "ROSARIO - SANTA FE - AR" }], packings: [], nfs: [] })).valor).toBe("ROSARIO - SANTA FE - AR · Prazo: A Confirmar"));
  it("Campo 18 usa aduanas extraídas", () => expect(get(18, buildCrtDraft({ invoices: [{ ...inv, customs_exit: "URUGUAIANA" }], packings: [], nfs: [] })).valor).toBe("Aduana de saída/fronteira: URUGUAIANA"));
  it("Campo 18 sem aduana fica a confirmar", () => expect(get(18).status).toBe("warn"));
  it("Campo 20 reembolso não aplicável", () => expect(get(20).valor).toBe("Não aplicável / A Confirmar"));
  it("limpa NCM no fim da descrição", () => expect(cleanDescription("TINTA ACRILICA - NCM:. 3208.10.10")).toBe("TINTA ACRILICA"));
  it("agrupa itens por NCM com subtotal", () => {
    const it1 = { ncm: "32081010", description: "TINTA A NCM: 3208.10.10", net_weight_kg: 10, quantity: null, unit: null, gross_weight_kg: null, value: null };
    expect(groupByNcm([it1, { ...it1, description: "TINTA B", net_weight_kg: 5 }, { ...it1, ncm: "3405.90.00", description: "CERA", net_weight_kg: 2 }])).toEqual([
      "NCM 3208.10.10 — P.L. 15,000 kg", "  • TINTA A — P.L. 10,000 kg", "  • TINTA B — P.L. 5,000 kg", "NCM 3405.90.00 — P.L. 2,000 kg", "  • CERA — P.L. 2,000 kg"]);
  });
});
