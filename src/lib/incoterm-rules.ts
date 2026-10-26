import { useEffect, useState } from "react";

export type FreightExpectation = "collect" | "prepaid" | "maritime";
export type IncotermRules = Record<string, FreightExpectation>;

export const INCOTERMS_2020 = ["EXW", "FCA", "CPT", "CIP", "DAP", "DPU", "DDP", "FAS", "FOB", "CFR", "CIF"] as const;

export const DEFAULT_RULES: IncotermRules = {
  EXW: "collect", FCA: "collect",
  CPT: "prepaid", CIP: "prepaid", DAP: "prepaid", DPU: "prepaid", DDP: "prepaid",
  FAS: "maritime", FOB: "maritime", CFR: "maritime", CIF: "maritime",
};

export const EXPECTATION_LABEL: Record<FreightExpectation, string> = {
  collect: "Freight Collect (frete a pagar no destino)",
  prepaid: "Freight Prepaid (frete pago na origem)",
  maritime: "Exclusivo aquaviário — apenas Atenção",
};

const KEY = "comexai.incoterm-rules.v1";
const EVT = "comexai-rules-change";

export function loadRules(): IncotermRules {
  if (typeof window === "undefined") return DEFAULT_RULES;
  try {
    return { ...DEFAULT_RULES, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return DEFAULT_RULES;
  }
}

export function saveRules(rules: IncotermRules) {
  localStorage.setItem(KEY, JSON.stringify(rules));
  window.dispatchEvent(new Event(EVT));
}

export function useIncotermRules() {
  const [rules, setRules] = useState<IncotermRules>(DEFAULT_RULES);
  useEffect(() => {
    const sync = () => setRules(loadRules());
    sync();
    window.addEventListener(EVT, sync);
    return () => window.removeEventListener(EVT, sync);
  }, []);
  return rules;
}

export type IncotermCheck = { status: "ok" | "warn"; title: string; detail: string; action: string; expected: string };

/** Avalia Incoterm x forma de frete do CRT (Campos 15/19/22). Divergências viram Alerta, nunca erro crítico. */
export function evaluateIncoterm(
  incoterm: string | null,
  freightPayment: "collect" | "prepaid" | null,
  rules: IncotermRules,
): IncotermCheck {
  const inc = incoterm?.toUpperCase().trim() ?? "";
  const exp = rules[inc];
  if (!inc || !exp) {
    return { status: "warn", title: "Incoterm não identificado", detail: "Não foi possível aplicar a matriz Incoterms 2020.", action: "Informar o Incoterm na Invoice/DU-E.", expected: "—" };
  }
  if (exp === "maritime") {
    return { status: "warn", title: `Incoterm ${inc} exclusivo do modal aquaviário`, detail: `Pelas regras ICC Incoterms 2020, ${inc} é destinado ao transporte marítimo/fluvial.`, action: "Recomenda-se adequar para FCA, CPT ou CIP no modal rodoviário.", expected: EXPECTATION_LABEL.maritime };
  }
  const expected = EXPECTATION_LABEL[exp];
  const payer = exp === "collect" ? "importador (destino)" : "exportador (origem)";
  if (!freightPayment) {
    return { status: "warn", title: `${inc}: forma de frete não identificada no CRT`, detail: `Para ${inc}, o Campo 15 deve indicar ${expected}; Campo 19 e desdobramento do Campo 22 a cargo do ${payer}.`, action: "Confirmar a forma de frete nos Campos 15/19 do CRT.", expected };
  }
  if (freightPayment !== exp) {
    return { status: "warn", title: `Alerta: ${inc} com frete ${freightPayment === "prepaid" ? "pago na origem" : "a pagar no destino"}`, detail: `O Incoterm ${inc} prevê ${expected}, mas o CRT indica o contrário.`, action: "Verificar o contrato de frete / matriz de custos (não é erro crítico de documento).", expected };
  }
  return { status: "ok", title: `${inc} coerente com a forma de frete`, detail: `CRT indica ${expected}, conforme a matriz Incoterms 2020.`, action: "Nenhuma ação necessária.", expected };
}
