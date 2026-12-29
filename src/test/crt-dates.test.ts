import { describe, expect, it } from "vitest";
import { crtDateFieldText, reconcileCrtDates } from "@/lib/crt-dates";
import type { ExtractedDoc } from "@/lib/extraction-schema";

const doc = (data: Partial<ExtractedDoc> = {}) => ({ items: [], freight_legs: [], referenced_documents: [], nfe_access_keys: [], ...data }) as ExtractedDoc;
const invoice = (issue_date: string | null, doc_number = "9912163175") => doc({ issue_date, doc_number });
const campo = (crt: ExtractedDoc, invoices: ExtractedDoc[], n: 7 | 21 | 23 | 24) => reconcileCrtDates(crt, invoices).find((c) => c.campo === n)!;

describe("datas do CRT x Commercial Invoice", () => {
  it("CRT anterior à fatura fica Divergente e preserva o local no Campo 7", () => {
    const crt = doc({
      issue_place: "Jundiai - SP - Brasil - 10/12/2026",
      sender_signature: "João",
      sender_signature_date: "10/12/2026",
      carrier_signature: "10/12/2026",
      consignee_signature: "10/12/2026",
    });
    const c7 = campo(crt, [invoice("11/12/2026")], 7);
    expect(c7.status).toBe("div");
    expect(c7.sugerido).toBe("Jundiai - SP - Brasil - 11/12/2026");
    expect(c7.motivo).toContain("10/12/2026");
    expect(c7.motivo).toContain("11/12/2026");
    for (const n of [21, 23, 24] as const) {
      expect(campo(crt, [invoice("11/12/2026")], n).status).toBe("div");
      expect(campo(crt, [invoice("11/12/2026")], n).sugerido).toBe("11/12/2026");
    }
    expect(crtDateFieldText(crt, 21)).toBe("João - 10/12/2026");
  });

  it("CRT posterior à fatura também fica Divergente", () => {
    const c = campo(doc({ issue_place: "Jundiai - SP - Brasil - 12/12/2026" }), [invoice("11/12/2026")], 7);
    expect(c.status).toBe("div");
    expect(c.sugerido).toBe("Jundiai - SP - Brasil - 11/12/2026");
  });

  it("datas iguais ficam Conformes", () => {
    const crt = doc({ issue_place: "Jundiai - SP - Brasil - 11/12/2026", sender_signature: "11/12/2026", carrier_signature: "11/12/2026", consignee_signature: "11/12/2026" });
    for (const c of reconcileCrtDates(crt, [invoice("11/12/2026")])) expect(c.status).toBe("ok");
    expect(campo(crt, [invoice("11/12/2026")], 7).sugerido).toBe("Jundiai - SP - Brasil - 11/12/2026");
    expect(campo(crt, [invoice("11/12/2026")], 21).sugerido).toBe("11/12/2026");
  });

  it("com várias faturas usa a mais recente e identifica sua origem", () => {
    const crt = doc({ issue_place: "Jundiai - SP - Brasil - 10/12/2026" });
    const c = campo(crt, [invoice("09/12/2026", "A"), invoice("11/12/2026", "B"), invoice("10/12/2026", "C")], 7);
    expect(c.status).toBe("div");
    expect(c.referenceDate).toBe("11/12/2026");
    expect(c.sugerido).toBe("Jundiai - SP - Brasil - 11/12/2026");
    expect(c.motivo).toContain("Commercial Invoice B");
  });

  it("data ausente ou ilegível na fatura fica em Atenção sem sugerir data", () => {
    const crt = doc({ issue_place: "Jundiai - SP - Brasil - 10/12/2026" });
    for (const c of reconcileCrtDates(crt, [invoice(null), invoice("data ilegível", "B")])) {
      expect(c.status).toBe("warn");
      expect(c.sugerido).toBe("—");
      expect(c.motivo).toContain("sem preencher por suposição");
    }
  });

  it("data ausente no CRT fica em Atenção e não é presumida", () => {
    const c = campo(doc({ issue_place: "Jundiai - SP - Brasil", issue_date: null }), [invoice("11/12/2026")], 7);
    expect(c.status).toBe("warn");
    expect(c.sugerido).toBe("—");
    expect(c.motivo).toContain("11/12/2026");
  });
});
