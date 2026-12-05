import { describe, expect, it } from "vitest";
import { docsFor } from "@/components/Workspace";

describe("Documentos por fluxo", () => {
  it("audita Importação apenas com Invoice, Packing List, Permiso e CRT", () => {
    expect(docsFor("import", "audit").map((doc) => doc.key)).toEqual(["invoice", "packing", "permiso", "crt"]);
  });

  it("preserva os cinco documentos da auditoria de Exportação", () => {
    expect(docsFor("export", "audit").map((doc) => doc.key)).toEqual(["invoice", "packing", "nf", "due", "crt"]);
  });

  it("preserva os três documentos de elaboração em cada fluxo", () => {
    expect(docsFor("import", "draft").map((doc) => doc.key)).toEqual(["invoice", "packing", "permiso"]);
    expect(docsFor("export", "draft").map((doc) => doc.key)).toEqual(["invoice", "packing", "nf"]);
  });
});