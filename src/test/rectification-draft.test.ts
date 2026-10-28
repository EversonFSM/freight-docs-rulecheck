import { describe, expect, it } from "vitest";
import { buildRectificationDraft, DRAFT_RULE, type DraftField } from "@/lib/rectification-draft";

const packField: DraftField = { campo: 11, nome: "Espécie das embalagens", atual: "24 pallets de madeira", sugerido: "18 pallets e 6 IBCs", motivo: "O PL declara 6 IBCs omitidos no CRT.", status: "div" };
const freightField: DraftField = { campo: 15, nome: "Frete total", atual: "USD 1.200", sugerido: "USD 1.350", motivo: "A soma dos trechos do Campo 22 é maior.", status: "warn" };
const valueField: DraftField = { campo: 14, nome: "Valor total", atual: "USD 10.000", sugerido: "USD 10.000", motivo: "Confere com a Invoice.", status: "ok" };

const fields: DraftField[] = [packField, freightField, valueField];

const draft = buildRectificationDraft({ crtNumber: "001234", title: "24 volumes", fields });

describe("minuta de retificação", () => {
  it("deixa uma linha em branco entre os pontos de atenção", () => {
    expect(draft).toContain("  DE:\n  24 pallets de madeira\n\n  PARA:\n  18 pallets e 6 IBCs\n\n  JUSTIFICATIVA:\n  O PL declara 6 IBCs omitidos no CRT.");
  });

  it("separa os itens com linha visual e numera a lista", () => {
    expect(draft).toContain(`\n\n${DRAFT_RULE}\n\n2. CAMPO 15 — Frete total`);
    expect(draft.split(DRAFT_RULE).length - 1).toBe(3);
    expect(draft).toContain("1. CAMPO 11 — Espécie das embalagens  [Divergente]");
    expect(draft).toContain("2. CAMPO 15 — Frete total  [Atenção]");
  });

  it("exclui campos conformes e mantém cabeçalho e fecho", () => {
    expect(draft).not.toContain("CAMPO 14");
    expect(draft).toContain("MINUTA DE RETIFICAÇÃO — CRT Nº 001234");
    expect(draft).toContain("Carga: 24 volumes");
    expect(draft.endsWith("antes da apresentação da carga no recinto aduaneiro.")).toBe(true);
  });

  it("não usa separadores quando nada há a retificar", () => {
    const empty = buildRectificationDraft({ crtNumber: "001234", title: "24 volumes", fields: [valueField] });
    expect(empty).not.toContain(DRAFT_RULE);
    expect(empty).toContain("Nenhum campo a retificar");
  });
});

describe("minuta com DU-E", () => {
  const due: DraftField[] = [
    { campo: 1, label: "DU-E", nome: "Valor total (VMCV) x Faturas", atual: "USD 9.900,00", sugerido: "USD 10.000,00", motivo: "VMCV diverge.", status: "div" },
    { campo: 2, label: "DU-E", nome: "Vínculo de NF-e (número e série)", atual: "NF 1 (Série 1)", sugerido: "NF 1 (Série 1)", motivo: "ok", status: "ok" },
  ];
  const d = buildRectificationDraft({ crtNumber: "001234", title: "x", fields, dueNumber: "26BR000", dueFields: due });
  it("inclui seção da DU-E com DE/PARA/JUSTIFICATIVA", () => {
    expect(d).toContain("DU-E Nº 26BR000 — ITENS A RETIFICAR");
    expect(d).toContain("1. DU-E — Valor total (VMCV) x Faturas  [Divergente]\n\n  DE:\n  USD 9.900,00\n\n  PARA:\n  USD 10.000,00\n\n  JUSTIFICATIVA:\n  VMCV diverge.");
    expect(d).toContain("CRT Nº 001234 — CAMPOS A RETIFICAR");
    expect(d).not.toContain("Vínculo de NF-e");
  });
  it("gera minuta só com a DU-E quando o CRT está conforme", () => {
    const only = buildRectificationDraft({ crtNumber: "—", title: "x", fields: [valueField], dueNumber: "26BR000", dueFields: due });
    expect(only).not.toContain("CAMPOS A RETIFICAR");
    expect(only).toContain("ITENS A RETIFICAR");
  });
});
