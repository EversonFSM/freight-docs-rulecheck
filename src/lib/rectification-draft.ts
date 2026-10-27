/**
 * Builds the plain-text rectification draft ("minuta") copied by the
 * "Copiar texto de retificação" button.
 *
 * Model required by the user:
 *  - one blank line between the attention points (DE / PARA / JUSTIFICATIVA);
 *  - a visible separator line between the items (and around the item list).
 */

export type DraftStatus = "ok" | "div" | "warn";

export type DraftField = {
  campo: number;
  nome: string;
  atual: string;
  sugerido: string;
  motivo: string;
  status: DraftStatus;
};

const STATUS_LABEL: Record<DraftStatus, string> = {
  ok: "Conforme",
  div: "Divergente",
  warn: "Atenção",
};

/** Visual separator between items of the draft. */
export const DRAFT_RULE = "─".repeat(60);

const indent = (value: string) =>
  (value ?? "")
    .split("\n")
    .map((line) => `  ${line.trim()}`)
    .join("\n");

const item = (f: DraftField, index: number) =>
  [
    `${index + 1}. CAMPO ${f.campo} — ${f.nome}  [${STATUS_LABEL[f.status]}]`,
    "",
    "  DE:",
    indent(f.atual),
    "",
    "  PARA:",
    indent(f.sugerido),
    "",
    "  JUSTIFICATIVA:",
    indent(f.motivo),
  ].join("\n");

export function buildRectificationDraft({
  crtNumber,
  title,
  fields,
}: {
  crtNumber: string;
  title: string;
  fields: DraftField[];
}): string {
  const header = [
    "MINUTA DE RETIFICAÇÃO — CRT Nº " + crtNumber,
    "Carga: " + title,
    "",
  ];

  const pending = fields.filter((f) => f.status !== "ok");
  if (!pending.length) {
    return [...header, "Nenhum campo a retificar: todas as conferências ficaram conformes."].join("\n");
  }

  const items = pending.map(item).join(`\n\n${DRAFT_RULE}\n\n`);

  return [
    ...header,
    DRAFT_RULE,
    "",
    items,
    "",
    DRAFT_RULE,
    "",
    "Solicita-se validar as divergências e retificar os campos acima antes da apresentação da carga no recinto aduaneiro.",
  ].join("\n");
}
