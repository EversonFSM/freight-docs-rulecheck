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
  const ref = i.campo14 ?? i.invoiceTotal;
  if (near(i.campo16, ref)) return { status: "ok", expected: ref, difference: 0, detail: `Sem frete/seguro destacados na Invoice: Campo 16${tag} (${c} ${fmt(i.campo16)}) equivale ao Campo 14/total.`, action: "Nenhuma ação necessária." };
  const difference = Math.round((i.campo16 - ref) * 100) / 100;
  const net = [inc16, i.invoiceIncoterm?.toUpperCase().trim()].some((t) => t && NET_TERMS.includes(t));
  return net
    ? { status: "div", expected: ref, difference, detail: `Incoterm de valor líquido e nenhum frete/seguro destacado na Invoice, mas o Campo 16 (${c} ${fmt(i.campo16)}) difere do Campo 14/total (${c} ${fmt(ref)}) em ${c} ${fmt(difference)}.`, action: "Retificar o Campo 16 ou destacar frete/seguro na Invoice." }
    : { status: "warn", expected: ref, difference, detail: `Campo 16 (${c} ${fmt(i.campo16)}) difere do total (${c} ${fmt(ref)}) em ${c} ${fmt(difference)}, mas a Invoice não destaca frete/seguro para justificar a dedução.`, action: "Confirmar os valores de frete e seguro na Invoice." };
}
