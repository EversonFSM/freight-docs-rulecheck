// Campo 16 do CRT (valor declarado das mercadorias) x Invoice (total, frete e seguro destacados). Módulo puro.
export type GvStatus = "ok" | "warn" | "div";
export type GoodsValueInput = {
  invoiceTotal: number | null;
  invoiceFreight: number | null;
  invoiceInsurance: number | null;
  invoiceIncoterm: string | null;
  campo14: number | null;
  campo16: number | null;
  campo16Incoterm: string | null;
  currency: string;
};
export type GoodsValueResult = { status: GvStatus; expected: number | null; difference: number | null; detail: string; action: string };

const NET_TERMS = ["EXW", "FCA", "FAS", "FOB"];
const fmt = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.01, Math.abs(b) * 0.005);

export function reconcileGoodsValue(i: GoodsValueInput): GoodsValueResult {
  const c = i.currency;
  const inc16 = i.campo16Incoterm?.toUpperCase().trim() || null;
  const tag = inc16 ? ` (${inc16})` : "";
  if (i.campo16 == null) return { status: "warn", expected: null, difference: null, detail: "Campo 16 (valor declarado das mercadorias) não identificado no CRT.", action: "Informar o valor declarado no Campo 16." };
  if (i.invoiceTotal == null) return { status: "warn", expected: null, difference: null, detail: `Campo 16${tag}: ${c} ${fmt(i.campo16)}; total da Invoice não identificado.`, action: "Enviar a Invoice com o valor total legível." };
  const freight = i.invoiceFreight ?? 0, ins = i.invoiceInsurance ?? 0;
  const hasDeductions = freight > 0 || ins > 0;
  if (hasDeductions) {
    const expected = Math.round((i.invoiceTotal - freight - ins) * 100) / 100;
    const parts = [freight > 0 && `frete (${c} ${fmt(freight)})`, ins > 0 && `seguro (${c} ${fmt(ins)})`].filter(Boolean).join(" e ");
    if (near(i.campo16, expected)) return { status: "ok", expected, difference: 0, detail: `Campo 16${tag} confere com a dedução de ${parts} da Invoice: ${c} ${fmt(i.invoiceTotal)} − deduções = ${c} ${fmt(expected)}.`, action: "Nenhuma ação necessária." };
    if (near(i.campo16, i.invoiceTotal) && inc16 && NET_TERMS.includes(inc16)) {
      const difference = Math.round((i.campo16 - expected) * 100) / 100;
      return { status: "div", expected, difference, detail: `Campo 16${tag} repete o total da Invoice (${c} ${fmt(i.invoiceTotal)}) sem deduzir ${parts}; esperado ${c} ${fmt(expected)} (diferença ${c} ${fmt(difference)}).`, action: "Retificar o Campo 16 com o valor líquido de frete e seguro." };
    }
    if (near(i.campo16, i.invoiceTotal)) return { status: "ok", expected: i.invoiceTotal, difference: 0, detail: `Campo 16${tag} igual ao total da Invoice (${c} ${fmt(i.invoiceTotal)}), com ${parts} incluídos.`, action: "Nenhuma ação necessária." };
    const difference = Math.round((i.campo16 - expected) * 100) / 100;
    return { status: "div", expected, difference, detail: `Campo 16${tag}: ${c} ${fmt(i.campo16)} · esperado ${c} ${fmt(i.invoiceTotal)} − ${parts} = ${c} ${fmt(expected)}. Diferença de ${c} ${fmt(difference)}.`, action: "Conferir a memória de cálculo e retificar o Campo 16 ou a Invoice." };
  }
  // Referência é sempre o total das Invoices: o Campo 14 pode estar divergente.
  const ref = i.invoiceTotal;
  if (near(i.campo16, ref)) return { status: "ok", expected: ref, difference: 0, detail: `Sem frete/seguro destacados na Invoice: Campo 16${tag} (${c} ${fmt(i.campo16)}) equivale ao total das Invoices.`, action: "Nenhuma ação necessária." };
  const difference = Math.round((i.campo16 - ref) * 100) / 100;
  const net = [inc16, i.invoiceIncoterm?.toUpperCase().trim()].some((t) => t && NET_TERMS.includes(t));
  return net
    ? { status: "div", expected: ref, difference, detail: `Incoterm de valor líquido e nenhum frete/seguro destacado na Invoice, mas o Campo 16 (${c} ${fmt(i.campo16)}) difere do total das Invoices (${c} ${fmt(ref)}) em ${c} ${fmt(difference)}.`, action: "Retificar o Campo 16 ou destacar frete/seguro na Invoice." }
    : { status: "warn", expected: ref, difference, detail: `Campo 16 (${c} ${fmt(i.campo16)}) difere do total (${c} ${fmt(ref)}) em ${c} ${fmt(difference)}, mas a Invoice não destaca frete/seguro para justificar a dedução.`, action: "Confirmar os valores de frete e seguro na Invoice." };
}

// Equações exibidas na memória de cálculo dos Campos 14 e 16.
export function campo14Equation(invoices: { doc_number: string | null; total_value: number | null }[], campo14: number | null, currency: string): string {
  const parts = invoices.map((d) => `${d.doc_number ?? "INV"} ${fmt(d.total_value ?? 0)}`);
  const total = Math.round(invoices.reduce((a, d) => a + (d.total_value ?? 0), 0) * 100) / 100;
  const left = `${parts.join(" + ") || "—"} = ${currency} ${fmt(total)}`;
  if (campo14 == null) return `${left} → Campo 14: não identificado`;
  const diff = Math.round((campo14 - total) * 100) / 100;
  return `${left} → Campo 14 ${currency} ${fmt(campo14)} (diferença ${currency} ${fmt(diff)})`;
}

export function campo16Equation(i: GoodsValueInput): string {
  const c = i.currency;
  if (i.invoiceTotal == null) return "Total da Invoice não identificado.";
  const f = i.invoiceFreight ?? 0, s = i.invoiceInsurance ?? 0;
  const expected = Math.round((i.invoiceTotal - f - s) * 100) / 100;
  const left = `Invoice ${c} ${fmt(i.invoiceTotal)} − frete ${c} ${fmt(f)} − seguro ${c} ${fmt(s)} = ${c} ${fmt(expected)}`;
  if (i.campo16 == null) return `${left} → Campo 16: não identificado`;
  const diff = Math.round((i.campo16 - expected) * 100) / 100;
  return `${left} → Campo 16 ${c} ${fmt(i.campo16)} (diferença ${c} ${fmt(diff)})`;
}

// Alerta informativo (não conta como divergência) quando FOB e FCA aparecem juntos.
export function fobFcaNotice(incoterms: (string | null | undefined)[]): string | null {
  const set = new Set(incoterms.map((t) => t?.toUpperCase().trim()).filter(Boolean));
  if (!set.has("FOB") || !set.has("FCA")) return null;
  return "FOB e FCA aparecem nos documentos. No Incoterms 2020, FOB é restrito ao transporte marítimo/fluvial; no rodoviário o termo adequado é FCA. Os valores costumam ser equivalentes (mercadoria entregue sem frete e seguro internacionais), mas convém padronizar o termo.";
}

export type DueValueInput = {
  vmcv: number | null;
  vmle: number | null;
  invoiceTotal: number | null;
  invoiceFreight: number | null;
  invoiceInsurance: number | null;
  invoiceIncoterms: (string | null)[];
  campo14: number | null;
  campo16: number | null;
  crtFreight: number | null;
  crtInsurance: number | null;
  currency: string;
  invoiceCurrencies?: (string | null)[];
  dueCurrency?: string | null;
  campo14Currency?: string | null;
  campo16Currency?: string | null;
  crtCurrency?: string | null;
};
export type DueValueCheck = GoodsValueResult & { actual: number | null };

// Compare each source independently: an absent CRT never hides an Invoice discrepancy.
export function reconcileDueValues(i: DueValueInput) {
  const round = (v: number) => Math.round(v * 100) / 100;
  const money = (v: number | null) => v == null ? "não identificado" : `${i.currency} ${fmt(v)}`;
  const currencies = i.invoiceCurrencies ?? [i.currency];
  const sameCurrency = (references: (string | null)[]) => {
    const names = [...references, i.dueCurrency === undefined ? i.currency : i.dueCurrency].map((c) => normalizeCurrency(c));
    return names.every(Boolean) && new Set(names).size === 1;
  };
  const invoiceCompatible = sameCurrency(currencies);
  const crtCompatible = (currency: string | null | undefined) => sameCurrency([currency === undefined ? i.currency : currency]);
  const check = (actual: number | null, expected: number | null, label: string, compatible = true): DueValueCheck => {
    const difference = actual == null || expected == null || !compatible ? null : round(actual - expected);
    const status: GvStatus = difference == null ? "warn" : near(actual ?? 0, expected ?? 0) ? "ok" : "div";
    return { actual, expected, difference, status,
      detail: !compatible ? `${label}: confirmar a moeda; sem conversão automática.` : `${label}: DU-E ${money(actual)} · referência ${money(expected)}${difference == null ? "; dados insuficientes" : status === "div" ? ` · diferença ${money(difference)}` : "; confere"}.`,
      action: status === "ok" ? "Nenhuma ação necessária." : status === "warn" ? "Confirmar valores e moeda." : "Conferir e retificar o valor divergente." };
  };
  const combine = (checks: DueValueCheck[], equation = ""): DueValueCheck => {
    const first = checks[0];
    if (!first) throw new Error("Reconciliação sem referências");
    const status: GvStatus = checks.some((c) => c.status === "div") ? "div" : checks.some((c) => c.status === "warn") ? "warn" : "ok";
    return { ...first, status, detail: [equation, ...checks.map((c) => c.detail)].filter(Boolean).join(" "), action: checks.find((c) => c.status === status)?.action ?? first.action };
  };
  const hasInvoiceCharges = i.invoiceFreight != null || i.invoiceInsurance != null;
  const netTerms = i.invoiceIncoterms.length > 0 && i.invoiceIncoterms.every((t) => t != null && NET_TERMS.includes(t.toUpperCase().trim()));
  let invoiceDeductions = hasInvoiceCharges ? round((i.invoiceFreight ?? 0) + (i.invoiceInsurance ?? 0)) : netTerms ? 0 : null;
  let invoiceNet = i.invoiceTotal == null || invoiceDeductions == null ? null : round(i.invoiceTotal - invoiceDeductions);
  const actualDeductions = i.vmcv == null || i.vmle == null ? null : round(i.vmcv - i.vmle);
  const crtDeductions = i.crtFreight == null && i.crtInsurance == null ? null : round((i.crtFreight ?? 0) + (i.crtInsurance ?? 0));
  // VMCV igual ao VMLE sem frete/seguro destacados (ou zerados): deduções zero, conforme, sem exigir o CRT.
  const noCharges = (i.invoiceFreight ?? 0) + (i.invoiceInsurance ?? 0) === 0;
  const zeroMatch = noCharges && actualDeductions != null && near(actualDeductions, 0);
  if (zeroMatch && invoiceNet == null && i.invoiceTotal != null) {
    invoiceDeductions = 0;
    invoiceNet = round(i.invoiceTotal);
  }
  const withExpected = (checks: DueValueCheck[]) => {
    const usable = zeroMatch ? checks.filter((c) => c.expected != null) : checks;
    return usable.length ? usable : checks;
  };
  const invoiceEquation = invoiceNet == null
    ? "Valor líquido da Invoice não verificável: faltam total, Incoterm líquido ou frete/seguro destacados."
    : `Invoice ${money(i.invoiceTotal)} − frete ${money(i.invoiceFreight ?? 0)} − seguro ${money(i.invoiceInsurance ?? 0)} = líquido FOB/FCA ${money(invoiceNet)} (parcelas não destacadas não são presumidas como custos adicionais).`;
  const deductionEquation = `DU-E: VMCV ${money(i.vmcv)} − VMLE ${money(i.vmle)} = deduções ${money(actualDeductions)}.`;
  // VMCV/VMLE may be declared in either Campo 14 or Campo 16: accept the field that matches; otherwise compare with the expected one.
  const crtFields = [
    { n: "14", v: i.campo14, c: i.campo14Currency },
    { n: "16", v: i.campo16, c: i.campo16Currency },
  ].filter((f) => f.v != null);
  const crtField = (actual: number | null, label: string, preferred: "14" | "16"): DueValueCheck[] => {
    if (!crtFields.length) return [];
    const match = actual == null ? undefined : crtFields.find((f) => crtCompatible(f.c) && near(actual, f.v ?? 0));
    const f = match ?? crtFields.find((x) => x.n === preferred) ?? crtFields[0]!;
    return [check(actual, f.v ?? null, `${label} x Campo ${f.n}`, crtCompatible(f.c))];
  };
  const vmcv = combine([
    check(i.vmcv, i.invoiceTotal, "VMCV x Invoice", invoiceCompatible),
    ...crtField(i.vmcv, "VMCV", "14"),
  ]);
  const vmle = combine(withExpected([
    check(i.vmle, invoiceNet, "VMLE x Invoice líquida", invoiceCompatible),
    ...crtField(i.vmle, "VMLE", "16"),
  ]));
  const crtSpread = i.campo14 == null || i.campo16 == null || near(i.campo14, i.campo16) && crtDeductions == null ? null : round(Math.abs(i.campo14 - i.campo16));
  const deductions = combine(withExpected([
    check(actualDeductions, invoiceDeductions, "Deduções DU-E x frete + seguro da Invoice", invoiceCompatible),
    check(actualDeductions, crtDeductions, "Deduções DU-E x frete internacional + seguro destacados no CRT", crtCompatible(i.crtCurrency)),
    ...(crtSpread == null ? [] : [check(crtSpread, crtDeductions, "Campo 14 − Campo 16 x frete + seguro do CRT", crtCompatible(i.crtCurrency) && crtCompatible(i.campo14Currency) && crtCompatible(i.campo16Currency))]),
  ]), `${deductionEquation} Invoice: frete ${money(i.invoiceFreight)} + seguro ${money(i.invoiceInsurance)} = ${money(invoiceDeductions)}. CRT: frete internacional ${money(i.crtFreight)} + seguro ${money(i.crtInsurance)} = ${money(crtDeductions)}.${crtSpread == null ? "" : ` Memória CRT: |Campo 14 ${money(i.campo14)} − Campo 16 ${money(i.campo16)}| = ${money(crtSpread)}.`}`);
  if (zeroMatch && deductions.status === "ok") deductions.detail += " VMCV igual ao VMLE e sem frete/seguro destacados: deduções zero, conforme.";
  if (actualDeductions != null && actualDeductions < 0) {
    deductions.status = "div";
    deductions.detail += " VMLE superior ao VMCV: deduções negativas; conferir os valores declarados.";
    deductions.action = "Conferir e retificar VMCV/VMLE; deduções de frete e seguro não podem ser negativas.";
  }
  return { vmcv, vmle, deductions, invoiceNet, invoiceDeductions, crtDeductions, actualDeductions, invoiceEquation, deductionEquation };
}

// Normaliza grafias de moeda: DOL, US$, U$S, U$, USD, dólar → USD; R$, real → BRL.
export function normalizeCurrency(c: string | null | undefined): string | null {
  const s = (c ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, "");
  if (!s) return null;
  if (/^(DOL|US\$|U\$S|U\$|USD|DOLAR(ES)?(AMERICANOS?)?|DOLLARS?)$/.test(s)) return "USD";
  if (/^(R\$|BRL|REA(L|IS))$/.test(s)) return "BRL";
  return s;
}

// Moedas da conferência comercial; a NF-e em reais é moeda fiscal e fica fora da comparação.
export function currencyAgreement(vals: (string | null | undefined)[]): "ok" | "warn" | "div" {
  const u = new Set(vals.map(normalizeCurrency).filter(Boolean));
  return u.size === 0 ? "warn" : u.size === 1 ? "ok" : "div";
}

// Campo 14: confere com o total das Invoices ou, quando o CRT declara Incoterm líquido (EXW/FCA/FAS/FOB),
// com o total menos frete e seguro destacados nas Invoices (ex.: Invoice CIP x CRT FCA).
export function checkCampo14(i: { invoiceTotal: number | null; invoiceFreight: number | null; invoiceInsurance: number | null; campo14: number | null; campo14Incoterm: string | null }): { status: GvStatus; expected: number | null; net: boolean } {
  if (i.invoiceTotal == null || i.campo14 == null) return { status: "warn", expected: i.invoiceTotal, net: false };
  if (near(i.campo14, i.invoiceTotal)) return { status: "ok", expected: i.invoiceTotal, net: false };
  const ded = (i.invoiceFreight ?? 0) + (i.invoiceInsurance ?? 0);
  const inc = i.campo14Incoterm?.toUpperCase().trim().slice(0, 3) ?? "";
  if (ded > 0 && NET_TERMS.includes(inc)) {
    const net = Math.round((i.invoiceTotal - ded) * 100) / 100;
    if (near(i.campo14, net)) return { status: "ok", expected: net, net: true };
  }
  return { status: "div", expected: i.invoiceTotal, net: false };
}

// Concordância de Incoterms: o Incoterm líquido do Campo 14 (ex.: FCA) não diverge da Invoice CIP
// quando a memória de cálculo confere (Campo 14 = Invoice − frete − seguro).
export function incotermAgreement(all: (string | null | undefined)[], crtIncoterm: string | null | undefined, campo14Net: boolean): GvStatus {
  const norm = (t: string | null | undefined) => t?.toUpperCase().trim() || null;
  const crtInc = norm(crtIncoterm);
  const set = new Set(all.map(norm).filter((t): t is string => !!t && !(campo14Net && t === crtInc)));
  if (campo14Net && set.size === 0 && crtInc) return "ok";
  return set.size === 0 ? "warn" : set.size === 1 ? "ok" : "div";
}
