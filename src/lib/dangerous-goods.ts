import type { DocKey, FileExtraction } from "./extraction-schema";

const KEYS: DocKey[] = ["invoice", "packing", "crt", "nf", "due"];
export type HazardStatus = "ok" | "warn" | "div";
export type HazardRow = {
  unNumber: string;
  classes: Partial<Record<DocKey, string[]>>;
  status: HazardStatus;
  detail: string;
};
const normalizeUn = (value: string | null | undefined) => (value ?? "").trim().replace(/^(UN|ONU)\s*[:.-]?\s*/i, "");
const normalizeClass = (value: string | null | undefined) => (value ?? "").trim().replace(/^(classe|class)\s*[:.-]?\s*/i, "").replace(",", ".");

// Compare explicit declarations only; a missing declaration is never evidence of safety.
export function reconcileDangerousGoods(extractions: FileExtraction[]) {
  const rows = new Map<string, HazardRow>();
  const present = KEYS.filter((key) => extractions.some((e) => e.docType === key));
  let incomplete = false;
  for (const { docType, data } of extractions) {
    const declaredItems = data.items.filter((item) => item.un_number || item.risk_class);
    const declarations = declaredItems.length ? declaredItems : [data];
    for (const declaration of declarations) {
      const un = normalizeUn(declaration.un_number);
      const risk = normalizeClass(declaration.risk_class);
      if (!un && !risk) continue;
      if (!/^\d{4}$/.test(un) || !/^[1-9](\.[1-6])?$/.test(risk)) incomplete = true;
      const key = un || "Não informado";
      const row = rows.get(key) ?? { unNumber: key, classes: {}, status: "ok", detail: "" };
      row.classes[docType] = [...new Set([...(row.classes[docType] ?? []), risk || "Não informada"])];
      rows.set(key, row);
    }
  }
  for (const row of rows.values()) {
    const classes = Object.values(row.classes).flat().filter((c) => c !== "Não informada");
    const conflict = new Set(classes).size > 1;
    const missing = present.some((key) => !row.classes[key]) || !row.classes.crt || !present.some((key) => key !== "crt");
    row.status = conflict ? "div" : missing || !/^\d{4}$/.test(row.unNumber) || Object.values(row.classes).flat().some((c) => !/^[1-9](\.[1-6])?$/.test(c)) ? "warn" : "ok";
    row.detail = conflict ? "Classes de risco conflitantes para o mesmo Número da ONU." : row.status === "warn" ? "Declaração ausente, incompleta ou inválida; confirmar nos documentos de origem e no CRT." : "Número da ONU e Classe de Risco coincidem nos documentos enviados.";
  }
  const result = [...rows.values()];
  const status: HazardStatus = result.some((r) => r.status === "div") ? "div" : incomplete || !result.length || result.some((r) => r.status === "warn") ? "warn" : "ok";
  return {
    rows: result,
    status,
    detail: !result.length ? "Número da ONU e Classe de Risco não informados; não é possível concluir se a carga é perigosa." : result.map((r) => `ONU ${r.unNumber}: ${r.detail}`).join(" "),
    action: status === "ok" ? "Nenhuma retificação identificada nos dados declarados; esta conferência não certifica a classificação da mercadoria." : "Confirmar Número da ONU e Classe de Risco na documentação do produto e harmonizar a declaração de mercadorias do Campo 11 do CRT; não preencher por inferência.",
  };
}