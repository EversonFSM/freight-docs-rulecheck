// Validade da DU-E: 15 dias corridos após a data de emissão. Browser-safe e puro.
export const DUE_VALIDITY_DAYS = 15;
export const DUE_WARN_DAYS = 3;
export type DueValidity = { status: "ok" | "warn" | "div"; issued: string | null; expires: string | null; daysLeft: number | null; detail: string; action: string };

const DAY = 86_400_000;
/** Aceita dd/mm/aaaa, dd-mm-aaaa, dd.mm.aaaa e aaaa-mm-dd (com ou sem hora). */
export function parseDate(raw: string | null | undefined): Date | null {
  const s = (raw ?? "").trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  let y: number, mo: number, d: number;
  if (m) [y, mo, d] = [+m[1]!, +m[2]!, +m[3]!];
  else if ((m = s.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/))) [d, mo, y] = [+m[1]!, +m[2]!, +m[3]!];
  else return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? dt : null;
}
const fmt = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "UTC" });

export function checkDueValidity(issueDate: string | null | undefined, today: Date = new Date()): DueValidity {
  const issued = parseDate(issueDate);
  if (!issued) return { status: "warn", issued: null, expires: null, daysLeft: null, detail: "Data de emissão da DU-E não identificada; não foi possível calcular a validade de 15 dias.", action: "Confirmar a data de emissão e a validade da DU-E no Portal Único." };
  const expires = new Date(issued.getTime() + DUE_VALIDITY_DAYS * DAY);
  const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const daysLeft = Math.round((expires.getTime() - now) / DAY);
  const base = { issued: fmt(issued), expires: fmt(expires), daysLeft };
  if (daysLeft < 0) return { ...base, status: "div", detail: `DU-E emitida em ${fmt(issued)} venceu em ${fmt(expires)} (${-daysLeft} dia(s) atrás).`, action: "Verificar prorrogação ou revalidação da DU-E antes do embarque." };
  if (daysLeft <= DUE_WARN_DAYS) return { ...base, status: "warn", detail: `DU-E emitida em ${fmt(issued)} vence em ${fmt(expires)}: ${daysLeft === 0 ? "vence hoje" : `restam ${daysLeft} dia(s)`}.`, action: "Embarcar antes do vencimento ou verificar prorrogação da DU-E." };
  return { ...base, status: "ok", detail: `DU-E emitida em ${fmt(issued)}, válida até ${fmt(expires)}: restam ${daysLeft} dia(s).`, action: "Nenhuma." };
}
