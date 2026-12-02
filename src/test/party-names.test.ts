import { describe, expect, it } from "vitest";
import { distinctParties, fullestName, sameParty } from "@/lib/party-names";

describe("party names", () => {
  it("CNPJ decides when both sides have it", () => {
    expect(sameParty("ACME IND LTDA - CNPJ 12.345.678/0001-90", "Acme Indústria e Comércio Ltda CNPJ 12345678000190")).toBe(true);
    expect(sameParty("ACME LTDA - CNPJ 12.345.678/0001-90", "ACME LTDA - CNPJ 98.765.432/0001-10")).toBe(false);
  });
  it("abbreviations and legal forms are not divergences", () => {
    expect(sameParty("Henkel Ltda.", "HENKEL LIMITADA")).toBe(true);
    expect(sameParty("Coimfer S.A.", "COIMFER SOCIEDAD ANONIMA")).toBe(true);
    expect(sameParty("Metalúrgica Ind. e Com. de Peças Ltda", "Metalurgica Industria e Comercio de Pecas Ltda")).toBe(true);
    expect(sameParty("Transp. Rodoviários Sul Ltda", "Transportes Rodoviarios Sul Ltda")).toBe(true);
  });
  it("different companies still diverge", () => {
    expect(sameParty("Henkel Ltda", "Loctite Argentina S.A.")).toBe(false);
  });
  it("suggests the fullest name", () => {
    expect(fullestName(["Metalúrgica Ind. e Com. Ltda", "Metalúrgica Indústria e Comércio Ltda"])).toBe("Metalúrgica Indústria e Comércio Ltda");
    expect(distinctParties(["Henkel Ltda", "HENKEL LIMITADA", "Outra S.A."])).toHaveLength(2);
  });
});
