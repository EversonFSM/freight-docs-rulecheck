import { buildCrtCoverage } from "@/lib/crt-fields";
import { cceRegistered } from "@/lib/cce";
import { missingInvoiceRefs } from "@/lib/invoice-refs";
import { useState, type ReactNode } from "react";
import {
  AlertTriangle, CheckCircle2, Scale, DollarSign, Link2, MapPin, Building2, Truck, PackageCheck,
  Layers, FileEdit, ShieldCheck, RotateCcw, ClipboardCopy, Check, Globe2, ChevronDown,
} from "lucide-react";
import { reconcileGoodsValue, reconcileDueValues, campo14Equation, campo16Equation, fobFcaNotice } from "@/lib/goods-value";
import { evaluateIncoterm, useIncotermRules } from "@/lib/incoterm-rules";
import type { DocKey, ExtractedDoc, FileExtraction } from "@/lib/extraction-schema";
import { Button } from "@/components/ui/button";
import { ReportHeader } from "@/components/ReportHeader";
import { reconcileDangerousGoods } from "@/lib/dangerous-goods";
import { reconcileNfLink, reconcileNfQuantity, reconcileNfDuplicates, nfLabel, type NfAttachmentCounts } from "@/lib/nfe-link";
import { checkItemDescription } from "@/lib/item-descriptions";
import { reconcilePackaging } from "@/lib/packaging";
import { reconcileFreight, freightSuggestion, COUNTRY_NAME, LEG_LABEL, TO_CONFIRM_LABEL } from "@/lib/borders";
import { buildRectificationDraft } from "@/lib/rectification-draft";
import { buildCrtDraft, crtDraftText, type CrtDraftField } from "@/lib/crt-draft";

type St = "ok" | "div" | "warn";
const Badge = ({ s, children }: { s: St; children?: ReactNode }) => {
  const cls = s === "ok" ? "bg-success/12 text-success ring-success/30" : s === "div" ? "bg-destructive/10 text-destructive ring-destructive/30" : "bg-warning/15 text-warning-foreground ring-warning/40";
  return <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ring-1 ${cls}`}>{children ?? (s === "ok" ? "Conforme" : s === "div" ? "Divergente" : "Atenção")}</span>;
};

const KEYS: DocKey[] = ["invoice", "packing", "crt", "nf", "due"];
const LABEL: Record<DocKey, string> = { invoice: "INV", packing: "PL", crt: "CRT", nf: "NF", due: "DU-E" };
const n = (v: number | null | undefined, d = 0) => (v == null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const sum = (docs: ExtractedDoc[], k: keyof ExtractedDoc) => {
  const vals = docs.map((d) => d[k]).filter((v): v is number => typeof v === "number");
  return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
};
const close = (a: number | null, b: number | null, tol = 0.005) => a == null || b == null || Math.abs(a - b) <= Math.max(0.01, Math.abs(b) * tol);
const cmp = (a: number | null, b: number | null): St => (a == null || b == null ? "warn" : close(a, b) ? "ok" : "div");
const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
const ncmKey = (s: string | null) => (s ?? "").replace(/\D/g, "").slice(0, 8);
const worst = (a: St[]): St => (a.includes("div") ? "div" : a.includes("warn") ? "warn" : "ok");

type Finding = { s: St; t: string; d: string; a: string; g: "crt" | "due" | "geral"; lbl?: string | undefined };
type MatrixRow = { l: string; c: Record<DocKey, string>; s: St };
type CrtField = { campo: number; label?: string; nome: string; atual: string; sugerido: string; motivo: string; status: St; lbl?: string | undefined };

export function LiveResults({ extractions, errors, onReset, submittedCounts }: { extractions: FileExtraction[]; errors: string[]; onReset: () => void; submittedCounts?: NfAttachmentCounts }) {
  const rules = useIncotermRules();
  const nfDuplicates = reconcileNfDuplicates(extractions);
  const by = (k: DocKey) => k === "nf" ? nfDuplicates.unique : extractions.filter((e) => e.docType === k && !e.cce).map((e) => e.data);
  const cces = extractions.filter((e) => e.cce).map((e) => ({ file: e.fileName, ev: e.cce! }));
  const inv = by("invoice"), pl = by("packing"), crtDocs = by("crt"), nf = by("nf"), due = by("due");
  const crt = crtDocs[0] ?? null;
  const dueDoc = due[0] ?? null;
  const counts = Object.fromEntries(KEYS.map((k) => [k, by(k).length])) as Record<DocKey, number>;
  const hazards = reconcileDangerousGoods(extractions);
  const hazardText = (key: DocKey) => hazards.rows.filter((r) => r.classes[key]).map((r) => `ONU ${r.unNumber} · Classe ${r.classes[key]?.join(" / ")}`).join("; ") || "ONU e Classe de Risco não informados";

  const invVal = sum(inv, "total_value");
  const plGross = sum(pl, "gross_weight_kg"), plNet = sum(pl, "net_weight_kg"), plVol = sum(pl, "volumes"), plCbm = sum(pl, "cbm");
  const nfBrl = sum(nf, "total_value_brl") ?? sum(nf, "total_value");
  const currency = inv[0]?.currency ?? crt?.currency ?? "USD";
  const incoterms = [...new Set([...inv, ...crtDocs, ...due].map((d) => d.incoterm?.toUpperCase().trim()).filter(Boolean))] as string[];

  const sGross = cmp(plGross, crt?.gross_weight_kg ?? null);
  const sNet = cmp(plNet, crt?.net_weight_kg ?? null);
  const sVol = cmp(plVol, crt?.volumes ?? null);
  const sCbm = cmp(plCbm, crt?.cbm ?? null);
  const pack = reconcilePackaging(pl, crt);
  const sPack = pack.status;
  const sValCrt = cmp(invVal, crt?.total_value ?? null);
  const gv = reconcileGoodsValue({ invoiceTotal: invVal, invoiceFreight: sum(inv, "freight_value"), invoiceInsurance: sum(inv, "insurance_value"), invoiceIncoterm: inv[0]?.incoterm ?? null, campo14: crt?.total_value ?? null, campo16: crt?.goods_value_declared ?? null, campo16Incoterm: crt?.goods_value_incoterm ?? null, currency: crt?.goods_value_currency ?? currency });
  const sGv: St = crt ? gv.status : "ok";
  const gvInput = { invoiceTotal: invVal, invoiceFreight: sum(inv, "freight_value"), invoiceInsurance: sum(inv, "insurance_value"), invoiceIncoterm: inv[0]?.incoterm ?? null, campo14: crt?.total_value ?? null, campo16: crt?.goods_value_declared ?? null, campo16Incoterm: crt?.goods_value_incoterm ?? null, currency: crt?.goods_value_currency ?? currency };
  const eq14 = campo14Equation(inv, crt?.total_value ?? null, currency);
  const eq16 = campo16Equation(gvInput);
  const fobFca = fobFcaNotice([...incoterms, crt?.goods_value_incoterm]);
  const completeInvoiceTotal = inv.length && inv.every((d) => d.total_value != null) ? invVal : null;
  const dueValue = reconcileDueValues({
    vmcv: dueDoc?.vmcv ?? null, vmle: dueDoc?.vmle ?? null,
    invoiceTotal: completeInvoiceTotal, invoiceFreight: sum(inv, "freight_value"), invoiceInsurance: sum(inv, "insurance_value"),
    invoiceIncoterms: inv.map((d) => d.incoterm), invoiceCurrencies: inv.map((d) => d.currency),
    campo14: crt?.total_value ?? null, campo16: crt?.goods_value_declared ?? null,
    crtFreight: crt?.freight_value ?? null, crtInsurance: crt?.insurance_value ?? null,
    currency, dueCurrency: dueDoc?.currency ?? null, campo14Currency: crt?.currency ?? null,
    campo16Currency: crt?.goods_value_currency ?? null, crtCurrency: crt?.freight_currency ?? crt?.currency ?? null,
  });
  const sValDue = dueValue.vmcv.status;
  const sInc: St = incoterms.length === 0 ? "warn" : incoterms.length === 1 ? "ok" : "div";

  const nfLink = reconcileNfLink(nf, due);
  const nfQuantity = reconcileNfQuantity(extractions, submittedCounts);
  const sLink: St = nfLink.status;

  const plCarriers = [...new Set(pl.map((d) => d.carrier).filter(Boolean))] as string[];
  const sCarrier: St = !crt?.carrier || !plCarriers.length ? "warn" : plCarriers.every((c) => norm(c).includes(norm(crt.carrier).slice(0, 6)) || norm(crt.carrier).includes(norm(c).slice(0, 6))) ? "ok" : "div";

  const customs = [crt?.customs_exit, crt?.customs_border].filter(Boolean).join(" / ");
  const fCur = crt?.freight_currency ?? "";
  const frInput = { legs: crt?.freight_legs ?? [], total: crt?.freight_total ?? null, external: crt?.freight_external ?? null, customs, itinerary: crt?.itinerary ?? null, currency: fCur, destination: crt?.destination ?? null, campo11: [crt?.packaging_description, ...(crt?.items ?? []).map((it) => it.description)].filter(Boolean).join(" | ") || null };
  const fr = reconcileFreight(frInput);
  const frSuggested = freightSuggestion(fr, frInput);
  const legs = fr.legs;
  const legsSum = fr.sum;
  const sFreightTotal: St = fr.totalStatus;
  const sFreightExt: St = fr.externalStatus;
  const sFreight: St = fr.status;
  const borderTxt = `${fr.border.label}${fr.border.country ? ` — Brasil x ${COUNTRY_NAME[fr.border.country]}` : ""}`;
  const incCheck = evaluateIncoterm(inv[0]?.incoterm ?? dueDoc?.incoterm ?? crt?.incoterm ?? null, crt?.freight_payment ?? null, rules);
  const payTxt = crt?.freight_payment === "collect" ? "Freight Collect" : crt?.freight_payment === "prepaid" ? "Freight Prepaid" : "não identificado";
  const legsTxt = legs.map((l) => `${l.description ?? "Trecho"} [${LEG_LABEL[l.kind]}]: ${fCur} ${n(l.value, 2)}`).join(" + ") || "—";
  const missingRefs = crt ? missingInvoiceRefs(inv.map((d) => d.doc_number), crt.referenced_documents) : [];
  const sRefs: St = !crt ? "warn" : missingRefs.length ? "warn" : "ok";

  // Itens por NCM
  const itemMap = new Map<string, { ncm: string; desc: string; descs: Partial<Record<DocKey, string>>; qty: Partial<Record<DocKey, number | null>> }>();
  for (const k of KEYS) for (const d of by(k)) for (const it of d.items) {
    const key = ncmKey(it.ncm);
    if (!key) continue;
    const row = itemMap.get(key) ?? { ncm: it.ncm ?? key, desc: it.description ?? "", descs: {}, qty: {} };
    if (!row.desc && it.description) row.desc = it.description;
    if (it.description && !row.descs[k]) row.descs[k] = it.description;
    row.qty[k] = (row.qty[k] ?? 0) + (it.quantity ?? 0) || (row.qty[k] ?? null);
    itemMap.set(key, row);
  }
  const present = KEYS.filter((k) => counts[k] > 0 && by(k).some((d) => d.items.length));
  const items = [...itemMap.values()].map((r) => {
    const missing = present.filter((k) => !(k in r.qty));
    const qs = Object.values(r.qty).filter((q): q is number => typeof q === "number" && q > 0);
    const qtyDiv = r.qty.invoice != null && r.qty.packing != null && !close(r.qty.invoice, r.qty.packing, 0);
    const descCheck = "crt" in r.qty && (r.descs.invoice || r.descs.nf) ? checkItemDescription({ crt: r.descs.crt, invoice: r.descs.invoice, nf: r.descs.nf }) : null;
    const descDiv = descCheck?.status === "div";
    const s: St = qtyDiv || descDiv ? "div" : missing.length ? "warn" : "ok";
    return { ...r, desc: r.descs.invoice ?? r.descs.nf ?? r.desc, s, qs, descCheck, descDiv };
  });

  // Guia de retificação
  const allNfs = [...nfLink.found, ...nfLink.missing];
  const dueFields: CrtField[] = dueDoc ? [
    { campo: 1, label: "DU-E — VMCV", nome: "Valor da Mercadoria na Condição de Venda", atual: `${dueDoc.currency ?? currency} ${n(dueDoc.vmcv, 2)}`, sugerido: dueValue.vmcv.expected == null ? "Confirmar o total das Invoices e o Campo 14 do CRT" : `${currency} ${n(dueValue.vmcv.expected, 2)} (total Invoice / Campo 14)`, motivo: `${dueValue.vmcv.detail} ${dueValue.vmcv.action}`, status: sValDue },
    { campo: 4, label: "DU-E — VMLE", nome: "Valor da Mercadoria no Local de Embarque", atual: `${dueDoc.currency ?? currency} ${n(dueDoc.vmle, 2)}`, sugerido: dueValue.invoiceNet == null ? "Confirmar o valor líquido da Invoice e o Campo 16 do CRT" : `${currency} ${n(dueValue.invoiceNet, 2)} (líquido FOB/FCA / Campo 16)`, motivo: `${dueValue.vmle.detail} ${dueValue.vmle.action}`, status: dueValue.vmle.status },
    { campo: 2, label: "DU-E", nome: "Vínculo de NF-e (número e série)", atual: nfLink.found.length ? nfLink.found.map(nfLabel).join(", ") : "Nenhuma NF-e enviada vinculada", sugerido: allNfs.length ? allNfs.map(nfLabel).join(", ") : "Informar as NF-e da exportação", motivo: nfLink.detail, status: sLink },
    { campo: 3, label: "DU-E", nome: "Peso Líquido (kg)", atual: `P.L. ${n(dueDoc.net_weight_kg, 3)} kg`, sugerido: `P.L. ${n(plNet, 3)} kg`, motivo: "Peso líquido da DU-E diverge da soma dos Packing Lists.", status: cmp(plNet, dueDoc.net_weight_kg) },
  ] : [];
  const fields: CrtField[] = crt ? [
    { campo: 3, nome: "Transportador", atual: crt.carrier ?? "—", sugerido: sCarrier === "ok" ? crt.carrier ?? "—" : `Validar entre ${[crt.carrier, ...plCarriers].filter(Boolean).join(" e ")}`, motivo: "Transportadora do CRT difere da indicada nos romaneios.", status: sCarrier },
    { campo: 11, nome: "Volumes, Mercadorias, NCM, ONU e Classe de Risco", atual: `${n(crt.volumes)} volumes (${pack.crText}) — NCM ${crt.items.map((i) => i.ncm).filter(Boolean).join(", ") || "—"} · ${hazardText("crt")}${items.filter((i) => i.descCheck?.crt).map((i) => `\nMercadoria NCM ${i.ncm}: ${i.descCheck!.crt}`).join("")}`, sugerido: `${n(plVol)} volumes (${pack.suggested}) — NCM ${items.map((i) => i.ncm).join(", ") || "—"} · ${hazards.status === "ok" ? hazardText("crt") : hazards.action}${items.filter((i) => i.descCheck?.commercial).map((i) => `\nMercadoria NCM ${i.ncm}: ${i.descDiv ? i.descCheck!.commercial : i.descCheck!.crt}`).join("")}`, motivo: `Volumes ou NCMs não coincidem com faturas/romaneios. ${sPack !== "ok" ? pack.detail + " " : ""}${hazards.status !== "ok" ? hazards.detail : ""}${items.filter((i) => i.descDiv).map((i) => ` Descrição da mercadoria (NCM ${i.ncm}) no CRT "${i.descCheck!.crt}" diverge da ${i.descCheck!.source === "invoice" ? "Invoice" : "NF-e"} "${i.descCheck!.commercial}".`).join("")}`, status: worst([sVol, sPack, hazards.status, items.some((i) => i.descDiv) ? "div" : "ok", items.some((i) => i.s === "div" || !("crt" in i.qty)) ? "warn" : "ok"]) },
    { campo: 12, nome: "Peso Bruto e Peso Líquido (kg)", atual: `P.B. ${n(crt.gross_weight_kg, 3)} kg · P.L. ${n(crt.net_weight_kg, 3)} kg`, sugerido: `P.B. ${n(plGross, 3)} kg · P.L. ${n(plNet, 3)} kg`, motivo: "Pesos divergem da soma dos Packing Lists.", status: worst([sGross, sNet]) },
    { campo: 13, nome: "Volume em m³ (Cubagem)", atual: `${n(crt.cbm, 5)} m³`, sugerido: `${n(plCbm, 5)} m³`, motivo: "Cubagem diverge da soma dos Packing Lists.", status: sCbm },
    { campo: 14, nome: "Valor da Mercadoria e Moeda (Incoterm)", atual: `${crt.incoterm ?? "—"} ${crt.currency ?? ""} ${n(crt.total_value, 2)}`, sugerido: `${incoterms[0] ?? "—"} ${currency} ${n(invVal, 2)}`, motivo: "Valor/Incoterm diverge das faturas.", status: worst([sValCrt, sInc]) },
    { campo: 15, nome: "Frete / Custos a pagar (Incoterm)", atual: `${payTxt} · ${fCur} ${n(crt.freight_total, 2)}`, sugerido: incCheck.expected, motivo: `${incCheck.detail} ${incCheck.action}`, status: incCheck.status },
    { campo: 16, nome: "Declaração do Valor das Mercadorias", atual: `${crt.goods_value_incoterm ?? "—"} ${crt.goods_value_currency ?? ""} ${n(crt.goods_value_declared, 2)}`, sugerido: `${crt.goods_value_incoterm ?? incoterms[0] ?? "—"} ${crt.goods_value_currency ?? currency} ${n(gv.expected, 2)}`, motivo: gv.detail, status: gv.status },
    { campo: 17, nome: "Documentos Anexos", atual: crt.referenced_documents.join(", ") || "—", sugerido: [...new Set([...crt.referenced_documents, ...missingRefs])].join(", ") || "—", motivo: `Faltam números de Commercial Invoice: ${missingRefs.join(", ")}.`, status: sRefs },
    { campo: 18, nome: "Formalidades de Alfândega (fronteira)", atual: `${customs || "—"} · ${borderTxt}`, sugerido: customs ? borderTxt : "Informar aduana de saída/fronteira", motivo: customs && !fr.border.country ? "Aduana informada, mas o ponto de fronteira não foi reconhecido entre as passagens Brasil x AR/UY/PY/BO/CL." : "Aduana de saída/fronteira não identificada.", status: customs && fr.border.country ? "ok" : "warn", lbl: TO_CONFIRM_LABEL },
    { campo: 22, nome: "Declarações e Observações (Memória de cálculo do frete)", atual: `${legsTxt} = ${fCur} ${n(legsSum, 2)}`, sugerido: frSuggested, motivo: [sFreightTotal !== "ok" && fr.totalDetail, sFreightExt !== "ok" && fr.externalDetail].filter(Boolean).join(" ") || fr.toConfirm.join(" "), status: sFreight, lbl: sFreight === "warn" ? TO_CONFIRM_LABEL : undefined },
  ] : [];
  const coverage = crt ? buildCrtCoverage(crt, inv, Object.fromEntries(fields.map((f) => [f.campo, f.status]))) : [];


  const findings: Finding[] = [];
  let grp: Finding["g"] = "geral";
  const add = (s: St, t: string, d: string, a: string) => findings.push({ s, t, d, a, g: grp });
  if (nfDuplicates.excluded) add("warn", "NF-e duplicadas nos anexos", nfDuplicates.detail, nfDuplicates.action);
  add(hazards.status, "Produtos perigosos — Número da ONU e Classe de Risco", hazards.detail, hazards.action);
  grp = "crt";
  if (crt) {
    add(worst([sGross, sNet]), "Pesos bruto e líquido", `CRT: P.B. ${n(crt.gross_weight_kg, 3)} / P.L. ${n(crt.net_weight_kg, 3)} kg · Romaneios: ${n(plGross, 3)} / ${n(plNet, 3)} kg.`, worst([sGross, sNet]) === "ok" ? "Nenhuma ação necessária." : "Retificar o Campo 12 ou o romaneio divergente.");
    add(worst([sVol, sCbm]), "Volumes e cubagem", `CRT: ${n(crt.volumes)} vol / ${n(crt.cbm, 3)} m³ · Romaneios: ${n(plVol)} vol / ${n(plCbm, 3)} m³.`, worst([sVol, sCbm]) === "ok" ? "Nenhuma ação necessária." : "Retificar os Campos 11/13.");
    add(sPack, "Espécie das embalagens: Packing List x Campo 11", pack.detail, pack.action);
    add(sValCrt, "Valor da mercadoria", `Memória de cálculo: ${eq14}.`, sValCrt === "ok" ? "Nenhuma ação necessária." : "Retificar o Campo 14.");
    add(gv.status, "Valor declarado (Campo 16) x Invoice (frete e seguro)", `Memória de cálculo: ${eq16}. ${gv.detail}`, gv.action);
    add(sCarrier, "Transportadora", `CRT: ${crt.carrier ?? "—"} · Romaneios: ${plCarriers.join(", ") || "—"}.`, sCarrier === "ok" ? "Nenhuma ação necessária." : "Confirmar a transportadora responsável.");
    add(sRefs, "Documentos anexos (Campo 17)", missingRefs.length ? `Número(s) de Commercial Invoice ausente(s) no Campo 17: ${missingRefs.join(", ")} (Shipment No., SO/PO/DN/Delivery não substituem a fatura).` : "Todas as Commercial Invoices estão referenciadas pelo número.", missingRefs.length ? "Incluir o número da Commercial Invoice no Campo 17." : "Nenhuma ação necessária.");
    add(incCheck.status, `Matriz Incoterms 2020 — ${incCheck.title}`, incCheck.detail, incCheck.action);
    add(sFreight, "Frete: Campos 15, 18, 19 e 22", `Fronteira (Campo 18): ${borderTxt}. Campo 22: ${legsTxt} (soma ${fCur} ${n(legsSum, 2)}). ${fr.totalDetail} ${fr.externalDetail}${fr.toConfirm.length ? ` Sem respaldo documental: ${fr.toConfirm.join(" ")}` : ""}`, sFreight === "ok" ? "Nenhuma ação necessária." : sFreight === "div" ? "Conferir a memória de cálculo do frete e retificar o Campo 15, 19 ou 22." : "Confirmar com o transportador a memória de cálculo do Campo 22 e os valores dos Campos 15 e 19 antes de aprovar.");
    if (sFreight === "warn") findings[findings.length - 1]!.lbl = TO_CONFIRM_LABEL;
  }
  grp = "geral";
  add(sInc, "Incoterm", incoterms.length ? `Incoterms encontrados: ${incoterms.join(", ")}.` : "Incoterm não identificado.", sInc === "ok" ? "Nenhuma ação necessária." : "Uniformizar o Incoterm entre os documentos.");
  grp = "due";
  if (dueDoc) add(nfQuantity.status, "Quantidade de NF-e anexadas x DU-E", nfQuantity.detail, nfQuantity.action);
  if (dueDoc) add(sLink, "Vínculo DU-E x NF-e (número e série)", nfLink.detail, sLink === "ok" ? "Nenhuma ação necessária." : sLink === "div" ? "Incluir na DU-E as NF-e não vinculadas ou conferir número/série." : "Enviar NF-e e DU-E com número e série legíveis.");
  if (dueDoc) {
    add(sValDue, "VMCV da DU-E x Invoice e Campo 14", dueValue.vmcv.detail, dueValue.vmcv.action);
    add(dueValue.vmle.status, "VMLE da DU-E x líquido da Invoice e Campo 16", dueValue.vmle.detail, dueValue.vmle.action);
    add(dueValue.deductions.status, "Deduções da DU-E x frete e seguro", dueValue.deductions.detail, dueValue.deductions.action);
    const netStatus = cmp(plNet, dueDoc.net_weight_kg);
    add(netStatus, "Peso líquido DU-E x Packing Lists", `DU-E: ${n(dueDoc.net_weight_kg, 3)} kg · Packing Lists: ${n(plNet, 3)} kg.`, netStatus === "ok" ? "Nenhuma ação necessária." : "Conferir o peso líquido declarado na DU-E e nos Packing Lists.");
  }
  grp = "geral";
  if (!crt) { const c = evaluateIncoterm(incoterms[0] ?? null, null, rules); add(c.status, `Matriz Incoterms 2020 — ${c.title}`, c.detail, c.action); }
  const divs = findings.filter((f) => f.s === "div").length, warns = findings.filter((f) => f.s === "warn").length;
  const overall: St = divs ? "div" : warns ? "warn" : "ok";

  const metrics = [
    { icon: overall === "ok" ? CheckCircle2 : AlertTriangle, label: "Status da Carga", value: overall === "ok" ? "Aprovado" : overall === "div" ? "Divergência" : "Atenção", note: `${divs} divergência(s) · ${warns} alerta(s)`, s: overall },
    { icon: Globe2, label: "Incoterm", value: incoterms.join(" / ") || "—", note: "Faturas · CRT · DU-E", s: sInc },
    { icon: Scale, label: "Divergência de Peso", value: plGross != null && crt?.gross_weight_kg != null ? `${n(crt.gross_weight_kg - plGross, 3)} kg` : "—", note: `CRT vs soma de ${pl.length} romaneio(s)`, s: sGross },
    { icon: DollarSign, label: `Valor ${currency} vs NF (R$)`, value: `${n(invVal, 2)}`, note: nfBrl != null ? `NF-e: R$ ${n(nfBrl, 2)}${invVal ? ` · taxa implícita ${n(nfBrl / invVal, 4)}` : ""}` : "NF-e não enviada", s: nfBrl != null && invVal ? "ok" : "warn" as St },
    { icon: Link2, label: "Vínculo DU-E x NF-e", value: sLink === "ok" ? "Vinculado" : sLink === "div" ? "Divergente" : "Incompleto", note: nfLink.found.length || nfLink.missing.length ? `${nfLink.found.length} de ${nfLink.found.length + nfLink.missing.length} NF vinculada(s)${nfLink.found[0] ? ` · ${nfLink.found.map(nfLabel).join(", ")}` : ""}` : "por número e série", s: sLink },
  ];
  const ring = { ok: "border-l-success", div: "border-l-destructive", warn: "border-l-warning" };
  const title = [inv[0]?.exporter ?? crt?.exporter, inv[0]?.importer ?? crt?.importer].filter(Boolean).join(" / ") || "Conferência dos documentos enviados";

  const consRows: { l: string; cons: string; crt: string; due: string; s: St }[] = [
    { l: `Valor Campo 14 (${currency})`, cons: n(invVal, 2), crt: n(crt?.total_value, 2), due: "—", s: sValCrt },
    { l: `Valor declarado Campo 16 (${crt?.goods_value_currency ?? currency})`, cons: `${n(gv.expected, 2)}${sum(inv, "freight_value") || sum(inv, "insurance_value") ? ` (frete ${n(sum(inv, "freight_value"), 2)} · seguro ${n(sum(inv, "insurance_value"), 2)})` : ""}`, crt: `${crt?.goods_value_incoterm ?? ""} ${n(crt?.goods_value_declared, 2)}`.trim(), due: "—", s: sGv },
    { l: "Peso bruto (kg)", cons: n(plGross, 3), crt: n(crt?.gross_weight_kg, 3), due: n(dueDoc?.gross_weight_kg, 3), s: sGross },
    { l: "Peso líquido (kg)", cons: n(plNet, 3), crt: n(crt?.net_weight_kg, 3), due: n(dueDoc?.net_weight_kg, 3), s: sNet },
    { l: "Volumes", cons: n(plVol), crt: n(crt?.volumes), due: n(dueDoc?.volumes), s: sVol },
    { l: "Espécie das embalagens", cons: pack.plText, crt: pack.crText, due: "—", s: sPack },
    { l: "Cubagem (m³)", cons: n(plCbm, 3), crt: n(crt?.cbm, 3), due: "—", s: sCbm },
  ];
  const dueRows: { l: string; cons: string; due: string; s: St }[] = [
    { l: `VMCV (${dueDoc?.currency ?? currency})`, cons: `Invoice ${n(completeInvoiceTotal, 2)} · Campo 14 ${n(crt?.total_value, 2)}`, due: n(dueDoc?.vmcv, 2), s: dueDoc ? sValDue : "warn" },
    { l: `VMLE (${dueDoc?.currency ?? currency})`, cons: `Invoice líquido ${n(dueValue.invoiceNet, 2)} · Campo 16 ${n(crt?.goods_value_declared, 2)}`, due: n(dueDoc?.vmle, 2), s: dueDoc ? dueValue.vmle.status : "warn" },
    { l: "Deduções de frete/seguro", cons: `Invoice ${n(dueValue.invoiceDeductions, 2)} · CRT ${n(dueValue.crtDeductions, 2)}`, due: n(dueValue.actualDeductions, 2), s: dueDoc ? dueValue.deductions.status : "warn" },
    { l: "Peso líquido (kg)", cons: n(plNet, 3), due: n(dueDoc?.net_weight_kg, 3), s: dueDoc ? cmp(plNet, dueDoc.net_weight_kg) : "warn" },
    { l: "NF-e vinculadas", cons: `${nf.length} NF-e`, due: `${nfLink.found.length} de ${nfLink.found.length + nfLink.missing.length}`, s: sLink },
    { l: "Quantidade de NF-e", cons: `${nfQuantity.attached} anexada(s)`, due: nfQuantity.listed == null ? "Não identificada" : `${nfQuantity.listed} listada(s)`, s: nfQuantity.status },
  ];
  // Matriz unificada: compara cada grandeza entre os documentos que a informam.
  const agree = (vals: (number | null | undefined)[]): St => {
    const v = vals.filter((x): x is number => typeof x === "number");
    if (!v.length) return "warn";
    return v.every((x) => close(x, v[0]!)) ? "ok" : "div";
  };
  const txtAgree = (vals: (string | null | undefined)[]): St => {
    const u = new Set(vals.map((x) => norm(x).slice(0, 6)).filter(Boolean));
    return u.size === 0 ? "warn" : u.size === 1 ? "ok" : "div";
  };
  const list = (vals: (string | null | undefined)[]) => [...new Set(vals.filter(Boolean))].join(" / ") || "—";
  const nfGross = sum(nf, "gross_weight_kg"), nfNet = sum(nf, "net_weight_kg"), nfVol = sum(nf, "volumes");
  const dash = (has: boolean, v: string) => (has ? v : "—");
  const matrix: MatrixRow[] = [
    { l: `Valor total (${currency})`, c: { invoice: n(invVal, 2), packing: "—", nf: nfBrl != null ? `R$ ${n(nfBrl, 2)}` : "—", crt: dash(!!crt, n(crt?.total_value, 2)), due: dash(!!dueDoc, `VMCV ${n(dueDoc?.vmcv, 2)}`) }, s: worst([invVal == null ? "warn" : "ok", crt ? sValCrt : "ok", dueDoc ? sValDue : "ok"]) },
    { l: "Moeda", c: { invoice: list(inv.map((d) => d.currency)), packing: "—", nf: nf.length ? "BRL" : "—", crt: dash(!!crt, crt?.currency ?? "—"), due: dash(!!dueDoc, dueDoc?.currency ?? "—") }, s: txtAgree([...inv, ...crtDocs, ...due].map((d) => d.currency)) },
    { l: "Incoterm", c: { invoice: list(inv.map((d) => d.incoterm)), packing: "—", nf: "—", crt: dash(!!crt, crt?.incoterm ?? "—"), due: dash(!!dueDoc, dueDoc?.incoterm ?? "—") }, s: sInc },
    { l: "Peso bruto (kg)", c: { invoice: n(sum(inv, "gross_weight_kg"), 3), packing: n(plGross, 3), nf: n(nfGross, 3), crt: dash(!!crt, n(crt?.gross_weight_kg, 3)), due: "—" }, s: agree([plGross, nfGross, crt?.gross_weight_kg]) },
    { l: "Peso líquido (kg)", c: { invoice: n(sum(inv, "net_weight_kg"), 3), packing: n(plNet, 3), nf: n(nfNet, 3), crt: dash(!!crt, n(crt?.net_weight_kg, 3)), due: dash(!!dueDoc, n(dueDoc?.net_weight_kg, 3)) }, s: agree([plNet, nfNet, crt?.net_weight_kg, dueDoc?.net_weight_kg]) },
    { l: "Volumes", c: { invoice: n(sum(inv, "volumes")), packing: n(plVol), nf: n(nfVol), crt: dash(!!crt, n(crt?.volumes)), due: "—" }, s: worst([agree([plVol, nfVol, crt?.volumes]), crt ? sPack : "ok"]) },
    { l: "Transportadora", c: { invoice: "—", packing: plCarriers.join(", ") || "—", nf: list(nf.map((d) => d.carrier)), crt: dash(!!crt, crt?.carrier ?? "—"), due: "—" }, s: txtAgree([...plCarriers, ...nf.map((d) => d.carrier), crt?.carrier]) },
    { l: "Faturas x Romaneios", c: { invoice: `${inv.length} · ${list(inv.map((d) => d.doc_number))}`, packing: `${pl.length} · ${list(pl.map((d) => d.doc_number))}`, nf: "—", crt: dash(!!crt, missingRefs.length ? `Falta ${missingRefs.join(", ")}` : "Campo 17 ok"), due: "—" }, s: worst([inv.length && pl.length ? "ok" : "warn", crt ? sRefs : "ok"]) },
    { l: "NF-e (número/série)", c: { invoice: "—", packing: "—", nf: `${nf.length} · ${nf.map((d) => d.doc_number).filter(Boolean).join(", ") || "—"}`, crt: "—", due: dash(!!dueDoc, nfQuantity.listed == null ? "—" : `${nfQuantity.listed} listada(s)`) }, s: dueDoc ? worst([sLink, nfQuantity.status]) : nf.length ? "ok" : "warn" },
  ];
  const exceptions = findings.filter((f) => f.s !== "ok").sort((x, y) => (x.s === y.s ? 0 : x.s === "div" ? -1 : 1));
  const conformes = findings.filter((f) => f.s === "ok");
  const crtDraft = buildCrtDraft({ invoices: inv, packings: pl, nfs: nf });
  const TH = "px-4 py-2.5";

  return (
    <section className="audit-report mt-10 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <ReportHeader title={title} crtNumber={crtDocs.map((d) => d.doc_number ?? "Não identificado").join(", ") || "Não enviado"} status={overall === "ok" ? "Aprovado" : overall === "div" ? "Divergência" : "Atenção"} onReset={onReset} exporter={inv[0]?.exporter ?? crt?.exporter} importer={inv[0]?.importer ?? crt?.importer} origin={crt?.origin ?? inv[0]?.origin} destination={crt?.destination ?? inv[0]?.destination} />

      {errors.length > 0 && (
        <div className="mb-4 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
          {errors.map((e) => <div key={e}>{e}</div>)}
        </div>
      )}

      {nfDuplicates.excluded > 0 && (
        <div role="alert" className="mb-4 flex items-start gap-2 rounded-md border border-warning/40 bg-warning/15 p-4 text-sm text-warning-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0 break-words">
            <p className="flex flex-wrap items-center gap-2 font-semibold">NF-e duplicadas nos anexos <Badge s="warn" /></p>
            <p className="mt-1">{nfDuplicates.detail}</p>
            <p className="mt-1">{nfDuplicates.action}</p>
          </div>
        </div>
      )}

      <div className="report-metrics grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {metrics.map((m) => (
          <div key={m.label} className={`rounded-lg border border-l-4 bg-card p-4 ${ring[m.s]}`}>
            <div className="flex items-center justify-between text-xs text-muted-foreground">{m.label} <m.icon className="h-4 w-4" /></div>
            <div className="mt-2 break-words font-display text-xl font-extrabold">{m.value}</div>
            <div className="mt-1 text-xs text-muted-foreground">{m.note}</div>
            <div className="mt-2"><Badge s={m.s} /></div>
          </div>
        ))}
      </div>


      <MatrixPanel rows={matrix} />

      <div className="mt-6 rounded-lg border bg-card">
        <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3"><ShieldCheck className="h-4 w-4 text-primary" /><h3 className="font-bold">Diagnóstico por exceção</h3><span className="ml-auto"><Badge s={overall}>{overall === "ok" ? "Risco Baixo" : overall === "div" ? "Risco Alto" : "Risco Moderado"}</Badge></span></div>
        {exceptions.length === 0 && <p className="px-5 py-4 text-sm text-success">Nenhuma divergência ou atenção encontrada.</p>}
        <div className="divide-y">
          {exceptions.map((r) => (
            <details key={r.t} className="group px-5 py-3">
              <summary className="flex cursor-pointer list-none items-center gap-3"><Badge s={r.s}>{r.lbl}</Badge><span className="font-semibold">{r.t}</span><ChevronDown className="ml-auto h-4 w-4 text-muted-foreground transition group-open:rotate-180" /></summary>
              <p className="mt-2 text-sm text-muted-foreground">{r.d}</p><p className="mt-1 text-sm"><span className="font-semibold text-primary">Ação:</span> {r.a}</p>
            </details>
          ))}
        </div>
        {conformes.length > 0 && <details className="border-t px-5 py-3 text-sm"><summary className="cursor-pointer text-muted-foreground">{conformes.length} conferência(s) conforme(s)</summary><ul className="mt-2 list-disc pl-5 text-muted-foreground">{conformes.map((f) => <li key={f.t}>{f.t}</li>)}</ul></details>}
        {fobFca && <p className="border-t px-5 py-3 text-xs"><span className="font-semibold text-primary">Informativo — FOB x FCA:</span> {fobFca}</p>}
      </div>

      <CrtDraftPanel fields={crtDraft} title={title} hasCrt={!!crt} />

      {(crt || dueDoc) && <RectGuide crtNumber={crt?.doc_number ?? "—"} dueNumber={dueDoc ? dueDoc.doc_number ?? "—" : undefined} title={title} fields={fields} dueFields={dueFields} />}

      {cces.length > 0 && (
        <div className="mt-6 overflow-hidden rounded-lg border bg-card">
          <div className="flex items-center gap-2 border-b px-5 py-3"><FileEdit className="h-4 w-4 text-primary" /><h3 className="font-bold">Cartas de Correção (CC-e)</h3><span className="ml-auto font-mono text-xs text-muted-foreground">{cces.length} evento(s) 110110</span></div>
          <div className="divide-y">
            {cces.map(({ file, ev }) => (
              <div key={file + ev.sequence} className="space-y-1 px-5 py-4 text-sm break-words">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {ev.nfNumber ? `NF ${ev.nfNumber} (Série ${ev.nfSeries})` : "NF-e não identificada"} · Correção nº {ev.sequence ?? "—"}
                  <Badge s={cceRegistered(ev) ? "ok" : "warn"}>{cceRegistered(ev) ? "Registrada na SEFAZ" : "Registro a confirmar"}</Badge>
                </p>
                <p className="text-xs text-muted-foreground">{file}{ev.issuedAt ? ` · ${ev.issuedAt}` : ""}{ev.protocol ? ` · Protocolo ${ev.protocol}` : ""}</p>
                <p className="rounded-md border bg-muted/40 p-3"><span className="font-semibold">Texto da correção:</span> {ev.correction}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      <details className="mt-6 rounded-lg border bg-card">
        <summary className="flex cursor-pointer items-center gap-2 px-5 py-3 font-bold"><Layers className="h-4 w-4 text-primary" />Detalhes e memórias de cálculo<span className="ml-auto text-xs font-normal text-muted-foreground">transporte, 24 campos, itens, perigosos, consolidação, CRT e DU-E</span></summary>
        <div className="border-t p-4">
      <div className="mt-6 rounded-lg border bg-card">
        <div className="flex items-center gap-2 border-b px-5 py-3"><Truck className="h-4 w-4 text-primary" /><h3 className="font-bold">Dados do Transporte</h3><span className="ml-2 font-mono text-xs text-muted-foreground">extraído do CRT {crt?.doc_number ?? "—"}</span></div>
        <div className="grid gap-px bg-border sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: Truck, l: "Placa", v: crt?.vehicle_plate ?? "—" },
            { icon: Building2, l: "Transportadora no CRT", v: crt?.carrier ?? "—" },
            { icon: Building2, l: "Transportadora nos romaneios", v: plCarriers.join(", ") || "—" },
            { icon: MapPin, l: "Origem / Destino", v: `${crt?.origin ?? "—"} → ${crt?.destination ?? "—"}` },
            { icon: Globe2, l: "Fronteira identificada", v: borderTxt },
            ...legs.map((l, k) => ({ icon: Truck, l: `Trecho ${k + 1} · ${LEG_LABEL[l.kind]}${fr.externalLeg === k ? " · = Campo 19" : ""}`, v: `${l.description ?? "—"}: ${fCur} ${n(l.value, 2)}` })),
          ].map((d) => (
            <div key={d.l} className="bg-card p-5"><div className="flex items-center gap-2 text-xs text-muted-foreground"><d.icon className="h-3.5 w-3.5" />{d.l}</div><div className="mt-1 font-medium">{d.v}</div></div>
          ))}
        </div>
      </div>

      {coverage.length > 0 && (
        <div className="mt-6 rounded-lg border bg-card">
          <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3"><Truck className="h-4 w-4 text-primary" /><h3 className="font-bold">Cobertura dos 24 campos do CRT</h3><span className="ml-auto text-xs text-muted-foreground">{coverage.filter((c) => c.status === "ok").length}/24 conformes</span></div>
          <div className="grid gap-px bg-border sm:grid-cols-2 lg:grid-cols-4">
            {coverage.map((c) => (
              <div key={c.campo} className="bg-card p-4">
                <div className="flex items-start justify-between gap-2"><span className="text-xs font-semibold text-muted-foreground">Campo {c.campo} · {c.nome}</span><Badge s={c.status} /></div>
                <div className="mt-1 whitespace-pre-line break-words text-sm font-medium">{c.valor}</div>
                <div className="mt-1 text-xs text-muted-foreground">{c.nota}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-6 overflow-hidden rounded-lg border bg-card">
        <div className="flex items-center gap-2 border-b px-5 py-3"><PackageCheck className="h-4 w-4 text-primary" /><h3 className="font-bold">Conciliação de Itens</h3><span className="ml-auto font-mono text-xs text-muted-foreground">quantidades por documento</span></div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-navy text-left text-xs text-navy-foreground"><tr><th className="px-4 py-2.5">NCM</th><th className="px-4 py-2.5">Descrição</th>{KEYS.map((k) => <th key={k} className="px-4 py-2.5 text-center">{LABEL[k]}</th>)}<th className="px-4 py-2.5">Status</th></tr></thead>
            <tbody>
              {items.length === 0 && <tr><td colSpan={8} className="px-4 py-6 text-center text-muted-foreground">Nenhum item com NCM identificado.</td></tr>}
              {items.map((it) => (
                <tr key={it.ncm} className="border-t align-top">
                  <td className="px-4 py-3 font-mono">{it.ncm}</td><td className="px-4 py-3">{it.desc}{it.descDiv && <div className="mt-1 flex items-start gap-1 text-xs font-medium text-destructive"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" /><span>CRT declara: {it.descCheck!.crt}</span></div>}</td>
                  {KEYS.map((k) => <td key={k} className="px-4 py-3 text-center font-mono text-xs">{k in it.qty ? (it.qty[k] ? n(it.qty[k]) : "✓") : <span className="text-muted-foreground">—</span>}</td>)}
                  <td className="px-4 py-3"><Badge s={it.s} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="mt-6 border bg-card">
        <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3"><AlertTriangle className="h-4 w-4 text-primary" /><h3 className="font-bold">Conciliação de Produtos Perigosos</h3><Badge s={hazards.status} /></div>
        {hazards.rows.length ? <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead className="bg-navy text-left text-xs text-navy-foreground"><tr><th className="px-4 py-3">Número da ONU</th>{KEYS.map((k) => <th className="px-4 py-3" key={k}>{LABEL[k]} · Classe de Risco</th>)}<th className="px-4 py-3">Status</th></tr></thead>
          <tbody>{hazards.rows.map((row) => <tr key={row.unNumber} className="border-t align-top"><td className="px-4 py-3 font-mono">{row.unNumber}</td>{KEYS.map((k) => <td className="px-4 py-3 font-mono" key={k}>{row.classes[k]?.join(" / ") || "—"}</td>)}<td className="px-4 py-3"><Badge s={row.status} /></td></tr>)}</tbody>
        </table></div> : null}
        <p className="px-5 py-3 text-sm text-muted-foreground">{hazards.detail}</p>
      </div>

      <div className="mt-6 overflow-hidden rounded-lg border bg-card">
        <div className="flex items-center gap-2 border-b px-5 py-3"><Layers className="h-4 w-4 text-primary" /><h3 className="font-bold">Consolidação de Faturas e Packing Lists</h3><span className="ml-auto font-mono text-xs text-muted-foreground">{inv.length} invoices · {pl.length} packing lists vs CRT e DU-E</span></div>
        <div className="grid gap-px bg-border md:grid-cols-2">
          <div className="bg-card p-5">
            <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">Commercial Invoices</p>
            {inv.map((i, k) => <div key={k} className="flex justify-between border-b py-1.5 font-mono text-sm last:border-0"><span>{i.doc_number ?? "—"}</span><span>{i.currency ?? ""} {n(i.total_value, 2)}</span></div>)}
            <div className="mt-2 flex justify-between font-mono text-sm font-bold"><span>Total</span><span>{currency} {n(invVal, 2)}</span></div>
          </div>
          <div className="bg-card p-5">
            <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">Packing Lists</p>
            {pl.map((p, k) => <div key={k} className="flex justify-between gap-3 border-b py-1.5 font-mono text-sm last:border-0"><span>#{p.doc_number ?? "—"}</span><span className="text-right">{n(p.volumes)} vol · PB {n(p.gross_weight_kg, 3)} · PL {n(p.net_weight_kg, 3)} kg · {n(p.cbm, 3)} m³</span></div>)}
            <div className="mt-2 flex justify-between gap-3 font-mono text-sm font-bold"><span>Total</span><span className="text-right">{n(plVol)} vol · PB {n(plGross, 3)} · PL {n(plNet, 3)} kg · {n(plCbm, 3)} m³</span></div>
          </div>
        </div>
      </div>

      <div className="mt-6 overflow-hidden rounded-lg border bg-card">
        <div className="flex items-center gap-2 border-b px-5 py-3"><Truck className="h-4 w-4 text-primary" /><h3 className="font-bold">Auditoria do CRT</h3><span className="ml-auto font-mono text-xs text-muted-foreground">INV/PL x CRT</span></div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-navy text-left text-xs text-navy-foreground"><tr><th className={TH}>Grandeza</th><th className={`${TH} text-right`}>Consolidado INV/PL</th><th className={`${TH} text-right`}>CRT</th><th className={TH}>Status</th></tr></thead>
            <tbody>{consRows.map((r) => <tr key={r.l} className="border-t"><td className="px-4 py-3 font-medium">{r.l}</td><td className="px-4 py-3 text-right font-mono">{r.cons}</td><td className="px-4 py-3 text-right font-mono">{r.crt}</td><td className="px-4 py-3"><Badge s={r.s} /></td></tr>)}</tbody>
          </table>
        </div>
        <div className="space-y-2 border-t px-5 py-4 text-sm">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Memória de cálculo</p>
          <p><span className="font-semibold">Campo 14:</span> <span className="font-mono">{eq14}</span></p>
          <p><span className="font-semibold">Campo 16:</span> <span className="font-mono">{eq16}</span></p>
          {fobFca && <p className="rounded-md border border-primary/30 bg-primary/5 p-3 text-xs"><span className="font-semibold text-primary">Informativo — FOB x FCA:</span> {fobFca}</p>}
        </div>
      </div>

      <div className="mt-6 overflow-hidden rounded-lg border bg-card">
        <div className="flex items-center gap-2 border-b px-5 py-3"><Link2 className="h-4 w-4 text-primary" /><h3 className="font-bold">Auditoria da DU-E</h3><span className="ml-auto font-mono text-xs text-muted-foreground">{dueDoc ? `DU-E ${dueDoc.doc_number ?? "—"}` : "DU-E não enviada"}</span></div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-navy text-left text-xs text-navy-foreground"><tr><th className={TH}>Grandeza</th><th className={`${TH} text-right`}>Consolidado INV/PL/NF</th><th className={`${TH} text-right`}>DU-E</th><th className={TH}>Status</th></tr></thead>
            <tbody>{dueRows.map((r) => <tr key={r.l} className="border-t"><td className="px-4 py-3 font-medium">{r.l}</td><td className="px-4 py-3 text-right font-mono">{r.cons}</td><td className="px-4 py-3 text-right font-mono">{r.due}</td><td className="px-4 py-3"><Badge s={r.s} /></td></tr>)}</tbody>
          </table>
        </div>
        <div className="space-y-2 border-t px-5 py-4 text-sm break-words">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Memória de cálculo da DU-E</p>
          <p><span className="font-semibold">Quantidade de NF-e:</span> {nfQuantity.detail}</p>
          <p className="font-mono">{dueValue.deductionEquation}</p>
          <p><span className="font-semibold">VMCV:</span> {dueValue.vmcv.detail}</p>
          <p><span className="font-semibold">VMLE:</span> {dueValue.vmle.detail}</p>
          <p><span className="font-semibold">Frete e seguro:</span> {dueValue.deductions.detail}</p>
        </div>
      </div>

        </div>
      </details>
      <p className="mt-6 flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground"><ShieldCheck className="h-3 w-3" />{extractions.length} arquivo(s) lidos apenas em memória e descartados após a conferência.</p>
    </section>
  );
}

function RectGuide({ crtNumber, dueNumber, title, fields, dueFields }: { crtNumber: string; dueNumber?: string | undefined; title: string; fields: CrtField[]; dueFields: CrtField[] }) {
  const [copied, setCopied] = useState(false);
  const pending = [...fields, ...dueFields].filter((f) => f.status !== "ok");
  const text = buildRectificationDraft({ crtNumber, title, fields, dueNumber, dueFields });
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); } catch {
      const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
    }
    setCopied(true); setTimeout(() => setCopied(false), 2500);
  };
  return (
    <div className="mt-6 rounded-lg border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3">
        <FileEdit className="h-4 w-4 text-primary" /><h3 className="font-bold">Guia de Retificação {dueNumber != null ? "do CRT e da DU-E" : "do CRT"}</h3><span className="font-mono text-xs text-muted-foreground">CRT nº {crtNumber}{dueNumber != null ? ` · DU-E nº ${dueNumber}` : ""}</span>
        <span className="ml-auto flex items-center gap-2">
          <Badge s={pending.length ? "warn" : "ok"}>{pending.length} campo(s) a retificar</Badge>
          <Button onClick={copy} disabled={!pending.length} className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50">
            {copied ? <Check className="h-3.5 w-3.5" /> : <ClipboardCopy className="h-3.5 w-3.5" />}{copied ? "Copiado!" : "Copiar texto de retificação"}
          </Button>
        </span>
      </div>
      <div className="divide-y">
        {([["crt", fields.filter((f) => f.status !== "ok")], ["due", dueFields.filter((f) => f.status !== "ok")]] as const).map(([doc, list]) => list.length > 0 && (
          <div key={doc}>
            <p className="bg-muted/50 px-5 py-2 text-xs font-semibold uppercase text-muted-foreground">{doc === "crt" ? `CRT nº ${crtNumber}` : `DU-E nº ${dueNumber}`}</p>
            <div className="divide-y">
        {list.map((f) => (
          <div key={`${doc}-${f.campo}`} className="grid gap-3 px-5 py-4 lg:grid-cols-[180px_1fr_1fr]">
            <div>
              <div className="flex items-center gap-2"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-navy font-mono text-[11px] text-navy-foreground">{doc === "due" ? "DU" : f.campo}</span><span className="text-sm font-semibold">{doc === "due" ? "DU-E" : `Campo ${f.campo}`}</span></div>
              <div className="mt-1 text-xs text-muted-foreground">{f.nome}</div><div className="mt-2"><Badge s={f.status}>{f.status === "warn" ? f.lbl : undefined}</Badge></div>
            </div>
            <div className={`rounded-md border p-3 text-sm ${f.status === "ok" ? "bg-muted/50" : "border-destructive/30 bg-destructive/5"}`}><div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">{doc === "due" ? "Valor atual na DU-E" : "Valor atual no CRT"}</div><span className={f.status === "ok" ? "" : "font-medium text-destructive"}>{f.atual}</span></div>
            <div className={`rounded-md border p-3 text-sm ${f.status === "ok" ? "bg-muted/50" : "border-success/30 bg-success/5"}`}><div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Valor sugerido</div><span className={`whitespace-pre-line ${f.status === "ok" ? "" : "font-medium text-success"}`}>{f.sugerido}</span>{f.status !== "ok" && <p className="mt-1 text-xs text-muted-foreground">{f.motivo}</p>}</div>
          </div>
        ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function MatrixPanel({ rows }: { rows: MatrixRow[] }) {
  const [onlyExc, setOnlyExc] = useState(true);
  const shown = onlyExc ? rows.filter((r) => r.s !== "ok") : rows;
  const hidden = rows.length - shown.length;
  return (
    <div className="mt-6 overflow-hidden rounded-lg border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3"><Layers className="h-4 w-4 text-primary" /><h3 className="font-bold">Matriz Unificada de Cruzamento</h3>
        <Button variant="outline" size="sm" className="ml-auto h-7 text-xs" onClick={() => setOnlyExc((v) => !v)}>{onlyExc ? `Mostrar todas (${hidden} conforme${hidden === 1 ? "" : "s"} oculta${hidden === 1 ? "" : "s"})` : "Somente exceções"}</Button>
      </div>
      {shown.length === 0 ? <p className="px-5 py-4 text-sm text-success">Todas as {rows.length} grandezas conferem entre os documentos.</p> : (
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead className="bg-navy text-left text-xs text-navy-foreground"><tr><th className="px-4 py-2.5">Grandeza</th>{KEYS.map((k) => <th key={k} className="px-4 py-2.5 text-right">{LABEL[k]}</th>)}<th className="px-4 py-2.5">Status</th></tr></thead>
          <tbody>{shown.map((r) => <tr key={r.l} className={`border-t ${r.s === "div" ? "bg-destructive/5" : r.s === "warn" ? "bg-warning/10" : ""}`}><td className="px-4 py-3 font-medium">{r.l}</td>{KEYS.map((k) => <td key={k} className="px-4 py-3 text-right font-mono text-xs">{r.c[k]}</td>)}<td className="px-4 py-3"><Badge s={r.s} /></td></tr>)}</tbody>
        </table></div>
      )}
    </div>
  );
}

function CrtDraftPanel({ fields, title, hasCrt }: { fields: CrtDraftField[]; title: string; hasCrt: boolean }) {
  const [copied, setCopied] = useState(false);
  const text = crtDraftText(fields, title);
  const todo = fields.filter((f) => f.status !== "ok").length;
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); } catch {
      const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
    }
    setCopied(true); setTimeout(() => setCopied(false), 2500);
  };
  return (
    <details open={!hasCrt} className="mt-6 rounded-lg border bg-card">
      <summary className="flex cursor-pointer flex-wrap items-center gap-2 px-5 py-3"><FileEdit className="h-4 w-4 text-primary" /><span className="font-bold">Draft do CRT</span><span className="text-xs text-muted-foreground">preenchido com Invoice, Packing List e NF-e</span><span className="ml-auto"><Badge s={todo ? "warn" : "ok"}>{todo} campo(s) a completar</Badge></span></summary>
      <div className="flex justify-end border-t px-5 py-2">
        <Button onClick={copy} size="sm" className="h-8 gap-1.5 text-xs">{copied ? <Check className="h-3.5 w-3.5" /> : <ClipboardCopy className="h-3.5 w-3.5" />}{copied ? "Copiado!" : "Copiar texto de emissão"}</Button>
      </div>
      <div className="grid gap-px bg-border sm:grid-cols-2">
        {fields.map((f) => (
          <div key={f.campo} className="bg-card p-4">
            <div className="flex items-start justify-between gap-2"><span className="text-xs font-semibold text-muted-foreground">Campo {f.campo} · {f.nome}</span>{f.status !== "ok" && <Badge s="warn">A completar</Badge>}</div>
            <div className="mt-1 whitespace-pre-line break-words text-sm font-medium">{f.valor}</div>
            <div className="mt-1 text-[11px] text-muted-foreground">Fonte: {f.fonte}</div>
          </div>
        ))}
      </div>
    </details>
  );
}
