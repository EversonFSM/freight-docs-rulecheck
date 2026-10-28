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
  /** Optional label replacing "CAMPO n" (used for DU-E items). */
  label?: string;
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
    `${index + 1}. ${f.label ?? `CAMPO ${f.campo}`} — ${f.nome}  [${STATUS_LABEL[f.status]}]`,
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

const section = (fields: DraftField[]) =>
  [DRAFT_RULE, "", fields.map(item).join(`\n\n${DRAFT_RULE}\n\n`), "", DRAFT_RULE];

export function buildRectificationDraft({
  crtNumber,
  title,
  fields,
  dueNumber,
  dueFields = [],
}: {
  crtNumber: string;
  title: string;
  fields: DraftField[];
  dueNumber?: string | undefined;
  dueFields?: DraftField[];
}): string {
  const withDue = dueNumber != null;
  const header = [
    "MINUTA DE RETIFICAÇÃO — CRT Nº " + crtNumber + (withDue ? " · DU-E Nº " + dueNumber : ""),
    "Carga: " + title,
    "",
  ];

  const crtPending = fields.filter((f) => f.status !== "ok");
  const duePending = dueFields.filter((f) => f.status !== "ok");
  if (!crtPending.length && !duePending.length) {
    return [...header, "Nenhum campo a retificar: todas as conferências ficaram conformes."].join("\n");
  }

  const body: string[] = [];
  if (!withDue) body.push(...section(crtPending));
  else {
    if (crtPending.length) body.push(`CRT Nº ${crtNumber} — CAMPOS A RETIFICAR`, "", ...section(crtPending));
    if (duePending.length) body.push(...(body.length ? [""] : []), `DU-E Nº ${dueNumber} — ITENS A RETIFICAR`, "", ...section(duePending));
  }

  return [
    ...header,
    ...body,
    "",
    "Solicita-se validar as divergências e retificar os campos acima antes da apresentação da carga no recinto aduaneiro.",
  ].join("\n");
}
