import { describe, expect, it } from "vitest";
import { checkDueValidity } from "@/lib/due-validity";
const today = new Date(2026, 11, 1);
describe("validade da DU-E (15 dias)", () => {
  it("válida com dias restantes", () => { const r = checkDueValidity("20/11/2026", today); expect(r.status).toBe("ok"); expect(r.daysLeft).toBe(4); expect(r.expires).toBe("05/12/2026"); });
  it("atenção nos últimos 3 dias", () => expect(checkDueValidity("2026-11-18", today).status).toBe("warn"));
  it("vencida após 15 dias exige prorrogação", () => { const r = checkDueValidity("10/11/2026", today); expect(r.status).toBe("div"); expect(r.action).toMatch(/prorrogação/); });
  it("sem data fica atenção", () => expect(checkDueValidity(null, today).status).toBe("warn"));
});
