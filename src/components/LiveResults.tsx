import { useState, type ReactNode } from "react";
import {
  AlertTriangle, CheckCircle2, Scale, DollarSign, Link2, MapPin, Building2, Truck, PackageCheck,
  Layers, FileEdit, ShieldCheck, RotateCcw, ClipboardCopy, Check, Globe2,
} from "lucide-react";
import { evaluateIncoterm, useIncotermRules } from "@/lib/incoterm-rules";
import type { DocKey, ExtractedDoc, FileExtraction } from "@/lib/extraction-schema";
import { ReportHeader } from "@/components/ReportHeader";
import { reconcileDangerousGoods } from "@/lib/dangerous-goods";
import { reconcilePackaging } from "@/lib/packaging";
import { SourceViewer, type SourceDoc, type SourceField } from "@/components/SourceViewer";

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

type Finding = { s: St; t: string; d: string; a: string };
type CrtField = { campo: number; nome: string; atual: string; sugerido: string; motivo: string; status: St };

export function LiveResults({ extractions, errors, onReset, files = [] }: { extractions: FileExtraction[]; errors: string[]; onReset: () => void; files?: (File | null)[] }) {
  const rules = useIncotermRules();
  const by = (k: DocKey) => extractions.filter((e) => e.docType === k).map((e) => e.data);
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
  const sValDue = cmp(invVal, dueDoc?.total_value ?? null);
  const sInc: St = incoterms.length === 0 ? "warn" : incoterms.length === 1 ? "ok" : "div";

  const nfKeys = new Set(nf.flatMap((d) => d.nfe_access_keys.map((k) => k.replace(/\D/g, ""))).filter((k) => k.length === 44));
  const dueKeys = new Set(due.flatMap((d) => [...d.nfe_access_keys, ...d.referenced_documents].map((k) => k.replace(/\D/g, ""))).filter((k) => k.length === 44));
  const sLink: St = !nf.length || !due.length ? "warn" : nfKeys.size && [...nfKeys].every((k) => dueKeys.has(k)) ? "ok" : nfKeys.size && dueKeys.size ? "div" : "warn";

  const plCarriers = [...new Set(pl.map((d) => d.carrier).filter(Boolean))] as string[];
  const sCarrier: St = !crt?.carrier || !plCarriers.length ? "warn" : plCarriers.every((c) => norm(c).includes(norm(crt.carrier).slice(0, 6)) || norm(crt.carrier).includes(norm(c).slice(0, 6))) ? "ok" : "div";

  const customs = [crt?.customs_exit, crt?.customs_border].filter(Boolean).join(" / ");
  const legs = (crt?.freight_legs ?? []).filter((l) => l.value != null);
  const legsSum = legs.length ? legs.reduce((a, l) => a + (l.value ?? 0), 0) : null;
  const fCur = crt?.freight_currency ?? "";
  const intlLeg = legs.find((l) => /internac|exter|fronteira\s*(a|ao|x)|destino/i.test(l.description ?? "")) ?? null;
  const sFreightTotal: St = cmp(legsSum, crt?.freight_total ?? null);
  const sFreightExt: St = cmp(intlLeg?.value ?? null, crt?.freight_external ?? null);
  const sFreight = worst([sFreightTotal, sFreightExt]);
  const incCheck = evaluateIncoterm(inv[0]?.incoterm ?? dueDoc?.incoterm ?? crt?.incoterm ?? null, crt?.freight_payment ?? null, rules);
  const payTxt = crt?.freight_payment === "collect" ? "Freight Collect" : crt?.freight_payment === "prepaid" ? "Freight Prepaid" : "não identificado";
  const legsTxt = legs.map((l) => `${l.description ?? "Trecho"}: ${fCur} ${n(l.value, 2)}`).join(" + ") || "—";
  const docNumbers = [...inv, ...pl].map((d) => d.doc_number).filter(Boolean) as string[];
  const crtRefs = norm((crt?.referenced_documents ?? []).join(" "));
  const missingRefs = docNumbers.filter((dnum) => !crtRefs.includes(norm(dnum)));
  const sRefs: St = !crt ? "warn" : missingRefs.length ? "warn" : "ok";

  // Itens por NCM
  const itemMap = new Map<string, { ncm: string; desc: string; qty: Partial<Record<DocKey, number | null>> }>();
  for (const k of KEYS) for (const d of by(k)) for (const it of d.items) {
    const key = ncmKey(it.ncm);
    if (!key) continue;
    const row = itemMap.get(key) ?? { ncm: it.ncm ?? key, desc: it.description ?? "", qty: {} };
    if (!row.desc && it.description) row.desc = it.description;
    row.qty[k] = (row.qty[k] ?? 0) + (it.quantity ?? 0) || (row.qty[k] ?? null);
    itemMap.set(key, row);
  }
  const present = KEYS.filter((k) => counts[k] > 0 && by(k).some((d) => d.items.length));
  const items = [...itemMap.values()].map((r) => {
    const missing = present.filter((k) => !(k in r.qty));
    const qs = Object.values(r.qty).filter((q): q is number => typeof q === "number" && q > 0);
    const qtyDiv = r.qty.invoice != null && r.qty.packing != null && !close(r.qty.invoice, r.qty.packing, 0);
    const s: St = qtyDiv ? "div" : missing.length ? "warn" : "ok";
    return { ...r, s, qs };
  });

  // Guia de retificação
  const fields: CrtField[] = crt ? [
    { campo: 3, nome: "Transportador", atual: crt.carrier ?? "—", sugerido: sCarrier === "ok" ? crt.carrier ?? "—" : `Validar entre ${[crt.carrier, ...plCarriers].filter(Boolean).join(" e ")}`, motivo: "Transportadora do CRT difere da indicada nos romaneios.", status: sCarrier },
    { campo: 11, nome: "Volumes, Mercadorias, NCM, ONU e Classe de Risco", atual: `${n(crt.volumes)} volumes (${pack.crText}) — NCM ${crt.items.map((i) => i.ncm).filter(Boolean).join(", ") || "—"} · ${hazardText("crt")}`, sugerido: `${n(plVol)} volumes (${pack.suggested}) — NCM ${items.map((i) => i.ncm).join(", ") || "—"} · ${hazards.status === "ok" ? hazardText("crt") : hazards.action}`, motivo: `Volumes ou NCMs não coincidem com faturas/romaneios. ${sPack !== "ok" ? pack.detail + " " : ""}${hazards.status !== "ok" ? hazards.detail : ""}`, status: worst([sVol, sPack, hazards.status, items.some((i) => i.s === "div" || !("crt" in i.qty)) ? "warn" : "ok"]) },
    { campo: 12, nome: "Peso Bruto e Peso Líquido (kg)", atual: `P.B. ${n(crt.gross_weight_kg, 3)} kg · P.L. ${n(crt.net_weight_kg, 3)} kg`, sugerido: `P.B. ${n(plGross, 3)} kg · P.L. ${n(plNet, 3)} kg`, motivo: "Pesos divergem da soma dos Packing Lists.", status: worst([sGross, sNet]) },
    { campo: 13, nome: "Volume em m³ (Cubagem)", atual: `${n(crt.cbm, 5)} m³`, sugerido: `${n(plCbm, 5)} m³`, motivo: "Cubagem diverge da soma dos Packing Lists.", status: sCbm },
    { campo: 14, nome: "Valor da Mercadoria e Moeda (Incoterm)", atual: `${crt.incoterm ?? "—"} ${crt.currency ?? ""} ${n(crt.total_value, 2)}`, sugerido: `${incoterms[0] ?? "—"} ${currency} ${n(invVal, 2)}`, motivo: "Valor/Incoterm diverge das faturas.", status: worst([sValCrt, sInc]) },
    { campo: 15, nome: "Frete / Custos a pagar (Incoterm)", atual: `${payTxt} · ${fCur} ${n(crt.freight_total, 2)}`, sugerido: incCheck.expected, motivo: `${incCheck.detail} ${incCheck.action}`, status: incCheck.status },
    { campo: 17, nome: "Documentos Anexos", atual: crt.referenced_documents.join(", ") || "—", sugerido: [...new Set([...crt.referenced_documents, ...missingRefs])].join(", ") || "—", motivo: `Faltam referências: ${missingRefs.join(", ")}.`, status: sRefs },
    { campo: 18, nome: "Formalidades de Alfândega", atual: customs || "—", sugerido: customs || "Informar aduana de saída/fronteira", motivo: "Aduana de saída/fronteira não identificada.", status: customs ? "ok" : "warn" },
    { campo: 22, nome: "Declarações e Observações (Memória de cálculo do frete)", atual: `${legsTxt} = ${fCur} ${n(legsSum, 2)}`, sugerido: `Soma = Campo 15 (${fCur} ${n(crt.freight_total, 2)}) · trecho internacional = Campo 19 (${fCur} ${n(crt.freight_external, 2)})`, motivo: [sFreightTotal !== "ok" && (legsSum == null || crt.freight_total == null ? "Valores de frete não informados para conferir a soma com o Campo 15." : "A soma dos trechos do Campo 22 não bate com o Campo 15."), sFreightExt !== "ok" && (intlLeg?.value == null || crt.freight_external == null ? "Trecho internacional ou Campo 19 não informado." : "O trecho internacional difere do Campo 19.")].filter(Boolean).join(" "), status: sFreight },
  ] : [];

  // Campos auditados por documento, para o visualizador lado a lado
  const num = (label: string, v: number | null, s: St, expected?: number | null, d = 2): SourceField => ({ label, value: n(v, d), expected: expected === undefined ? undefined : n(expected, d), s: v == null ? "warn" : s, terms: v == null ? [] : [{ kind: "num", v }] });
  const txt = (label: string, v: string | null | undefined, s: St, expected?: string): SourceField => ({ label, value: v || "—", expected, s: v ? s : "warn", terms: v ? [{ kind: "text", v }] : [] });
  const sourceDocs: SourceDoc[] = extractions.map((e, i) => {
    const d = e.data, f: SourceField[] = [];
    const refSt: St = e.docType === "invoice" || e.docType === "packing" ? (d.doc_number && missingRefs.includes(d.doc_number) ? "warn" : "ok") : "ok";
    f.push(txt("Número do documento", d.doc_number, refSt, refSt === "ok" ? undefined : "Referenciado no Campo 17 do CRT"));
    if (e.docType === "invoice") f.push(num(`Valor total (${d.currency ?? currency})`, d.total_value, worst([sValCrt, dueDoc ? sValDue : "ok"]), crt?.total_value ?? dueDoc?.total_value), txt("Incoterm", d.incoterm, sInc, incoterms.join(" / ")));
    if (e.docType === "packing") f.push(num("Peso bruto (kg)", d.gross_weight_kg, sGross, null, 3), num("Peso líquido (kg)", d.net_weight_kg, sNet, null, 3), num("Volumes", d.volumes, sVol, null, 0), txt("Espécie das embalagens", d.packaging_description, sPack, sPack === "ok" ? undefined : `CRT: ${pack.crText}`), num("Cubagem (m³)", d.cbm, sCbm, null, 3), txt("Transportadora", d.carrier, sCarrier, crt?.carrier ?? undefined));
    if (e.docType === "crt") f.push(
      num("Campo 12 · Peso bruto (kg)", d.gross_weight_kg, sGross, plGross, 3), num("Campo 12 · Peso líquido (kg)", d.net_weight_kg, sNet, plNet, 3),
      num("Campo 11 · Volumes", d.volumes, sVol, plVol, 0), txt("Campo 11 · Espécie das embalagens", d.packaging_description, sPack, pack.plText), num("Campo 13 · Cubagem (m³)", d.cbm, sCbm, plCbm, 3),
      num(`Campo 14 · Valor (${d.currency ?? ""})`, d.total_value, sValCrt, invVal), txt("Incoterm", d.incoterm, sInc, incoterms.join(" / ")),
      txt("Campo 3 · Transportador", d.carrier, sCarrier, plCarriers.join(", ")),
      num("Campo 15 · Frete total", d.freight_total, sFreightTotal, legsSum), num("Campo 19 · Frete externo", d.freight_external, sFreightExt, intlLeg?.value ?? null));
    if (e.docType === "due") f.push(num("Valor total", d.total_value, sValDue, invVal), num("Peso bruto (kg)", d.gross_weight_kg, cmp(d.gross_weight_kg, plGross), plGross, 3), txt("Incoterm", d.incoterm, sInc, incoterms.join(" / ")), ...d.nfe_access_keys.map((k) => txt("Chave NF-e vinculada", k, nfKeys.has(k.replace(/\D/g, "")) ? "ok" : sLink)));
    if (e.docType === "nf") f.push(num("Valor total (R$)", d.total_value_brl ?? d.total_value, nfBrl != null && invVal ? "ok" : "warn"), ...d.nfe_access_keys.map((k) => txt("Chave de acesso NF-e", k, dueKeys.has(k.replace(/\D/g, "")) ? "ok" : sLink, "Presente na DU-E")));
    for (const it of d.items) {
      const row = items.find((r) => r.ncm && ncmKey(r.ncm) === ncmKey(it.ncm));
      if (!row || row.s === "ok") continue;
      f.push({ label: `Item NCM ${it.ncm}`, value: `${n(it.quantity)} ${it.unit ?? ""} · ${it.description ?? ""}`.trim(), expected: row.qty.invoice != null ? `${n(row.qty.invoice)} (Invoice)` : undefined, s: row.s, terms: [{ kind: "text", v: it.ncm ?? "" }, ...(it.quantity != null ? [{ kind: "num" as const, v: it.quantity }] : [])] });
    }
    f.sort((a, b) => ({ div: 0, warn: 1, ok: 2 })[a.s] - ({ div: 0, warn: 1, ok: 2 })[b.s]);
    return { id: `${i}-${e.fileName}`, docType: e.docType, label: LABEL[e.docType], fileName: e.fileName, file: files[i] ?? null, fields: f };
  });

  const findings: Finding[] = [];
  const add = (s: St, t: string, d: string, a: string) => findings.push({ s, t, d, a });
  add(hazards.status, "Produtos perigosos — Número da ONU e Classe de Risco", hazards.detail, hazards.action);
  if (!crt) add("warn", "CRT não enviado", "Sem o CRT não é possível auditar pesos, valores e rota do transporte.", "Anexar o CRT do embarque.");
  if (crt) {
    add(worst([sGross, sNet]), "Pesos bruto e líquido", `CRT: P.B. ${n(crt.gross_weight_kg, 3)} / P.L. ${n(crt.net_weight_kg, 3)} kg · Romaneios: ${n(plGross, 3)} / ${n(plNet, 3)} kg.`, worst([sGross, sNet]) === "ok" ? "Nenhuma ação necessária." : "Retificar o Campo 12 ou o romaneio divergente.");
    add(worst([sVol, sCbm]), "Volumes e cubagem", `CRT: ${n(crt.volumes)} vol / ${n(crt.cbm, 3)} m³ · Romaneios: ${n(plVol)} vol / ${n(plCbm, 3)} m³.`, worst([sVol, sCbm]) === "ok" ? "Nenhuma ação necessária." : "Retificar os Campos 11/13.");
    add(sPack, "Espécie das embalagens: Packing List x Campo 11", pack.detail, pack.action);
    add(sValCrt, "Valor da mercadoria", `Faturas: ${currency} ${n(invVal, 2)} · CRT: ${crt.currency ?? ""} ${n(crt.total_value, 2)}.`, sValCrt === "ok" ? "Nenhuma ação necessária." : "Retificar o Campo 14.");
    add(sCarrier, "Transportadora", `CRT: ${crt.carrier ?? "—"} · Romaneios: ${plCarriers.join(", ") || "—"}.`, sCarrier === "ok" ? "Nenhuma ação necessária." : "Confirmar a transportadora responsável.");
    add(sRefs, "Documentos anexos (Campo 17)", missingRefs.length ? `Não referenciados no CRT: ${missingRefs.join(", ")}.` : "Todas as faturas e romaneios estão referenciados.", missingRefs.length ? "Incluir as referências no Campo 17." : "Nenhuma ação necessária.");
    add(incCheck.status, `Matriz Incoterms 2020 — ${incCheck.title}`, incCheck.detail, incCheck.action);
    add(sFreight, "Frete: Campo 22 x Campos 15 e 19", `Campo 22: ${legsTxt} (soma ${fCur} ${n(legsSum, 2)}) · Campo 15: ${fCur} ${n(crt.freight_total, 2)} · Campo 19: ${fCur} ${n(crt.freight_external, 2)}.`, sFreight === "ok" ? "Nenhuma ação necessária." : "Conferir a memória de cálculo do frete e retificar o Campo 15, 19 ou 22.");
  }
  add(sInc, "Incoterm", incoterms.length ? `Incoterms encontrados: ${incoterms.join(", ")}.` : "Incoterm não identificado.", sInc === "ok" ? "Nenhuma ação necessária." : "Uniformizar o Incoterm entre os documentos.");
  add(sLink, "Vínculo DU-E x NF-e", !nf.length || !due.length ? "NF-e ou DU-E não enviada." : sLink === "ok" ? "Todas as chaves de NF-e constam na DU-E." : "Chaves de NF-e não localizadas na DU-E.", sLink === "ok" ? "Nenhuma ação necessária." : "Conferir as chaves vinculadas na DU-E.");
  if (dueDoc) add(sValDue, "Valor faturas x DU-E", `Faturas: ${n(invVal, 2)} · DU-E: ${n(dueDoc.total_value, 2)}.`, sValDue === "ok" ? "Nenhuma ação necessária." : "Retificar a DU-E ou a fatura.");
  if (!crt) { const c = evaluateIncoterm(incoterms[0] ?? null, null, rules); add(c.status, `Matriz Incoterms 2020 — ${c.title}`, c.detail, c.action); }
  const divs = findings.filter((f) => f.s === "div").length, warns = findings.filter((f) => f.s === "warn").length;
  const overall: St = divs ? "div" : warns ? "warn" : "ok";

  const metrics = [
    { icon: overall === "ok" ? CheckCircle2 : AlertTriangle, label: "Status da Carga", value: overall === "ok" ? "Aprovado" : overall === "div" ? "Divergência" : "Atenção", note: `${divs} divergência(s) · ${warns} alerta(s)`, s: overall },
    { icon: Globe2, label: "Incoterm", value: incoterms.join(" / ") || "—", note: "Faturas · CRT · DU-E", s: sInc },
    { icon: Scale, label: "Divergência de Peso", value: plGross != null && crt?.gross_weight_kg != null ? `${n(crt.gross_weight_kg - plGross, 3)} kg` : "—", note: `CRT vs soma de ${pl.length} romaneio(s)`, s: sGross },
    { icon: DollarSign, label: `Valor ${currency} vs NF (R$)`, value: `${n(invVal, 2)}`, note: nfBrl != null ? `NF-e: R$ ${n(nfBrl, 2)}${invVal ? ` · taxa implícita ${n(nfBrl / invVal, 4)}` : ""}` : "NF-e não enviada", s: nfBrl != null && invVal ? "ok" : "warn" as St },
    { icon: Link2, label: "Vínculo DU-E x NF-e", value: sLink === "ok" ? "Vinculado" : sLink === "div" ? "Divergente" : "Incompleto", note: `${nfKeys.size} chave(s) NF-e`, s: sLink },
  ];
  const ring = { ok: "border-l-success", div: "border-l-destructive", warn: "border-l-warning" };
  const title = [inv[0]?.exporter ?? crt?.exporter, inv[0]?.importer ?? crt?.importer].filter(Boolean).join(" / ") || "Conferência dos documentos enviados";

  const consRows: { l: string; cons: string; crt: string; due: string; s: St }[] = [
    { l: `Valor total (${currency})`, cons: n(invVal, 2), crt: n(crt?.total_value, 2), due: n(dueDoc?.total_value, 2), s: worst([sValCrt, dueDoc ? sValDue : "ok"]) },
    { l: "Peso bruto (kg)", cons: n(plGross, 3), crt: n(crt?.gross_weight_kg, 3), due: n(dueDoc?.gross_weight_kg, 3), s: sGross },
    { l: "Peso líquido (kg)", cons: n(plNet, 3), crt: n(crt?.net_weight_kg, 3), due: n(dueDoc?.net_weight_kg, 3), s: sNet },
    { l: "Volumes", cons: n(plVol), crt: n(crt?.volumes), due: n(dueDoc?.volumes), s: sVol },
    { l: "Espécie das embalagens", cons: pack.plText, crt: pack.crText, due: "—", s: sPack },
    { l: "Cubagem (m³)", cons: n(plCbm, 3), crt: n(crt?.cbm, 3), due: "—", s: sCbm },
  ];

  return (
    <section className="audit-report mt-10 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <ReportHeader title={title} crtNumber={crtDocs.map((d) => d.doc_number ?? "Não identificado").join(", ") || "Não enviado"} status={overall === "ok" ? "Aprovado" : overall === "div" ? "Divergência" : "Atenção"} onReset={onReset} />

      <div className="mb-4 flex items-start gap-2 rounded-md border border-success/30 bg-success/5 p-3 text-xs">
        <ShieldCheck className="h-4 w-4 shrink-0 text-success" />
        <span>{extractions.length} arquivo(s) processado(s) em memória no servidor e descartado(s) imediatamente. Os originais ficam só nesta aba para a comparação abaixo.</span>
      </div>
      {errors.length > 0 && (
        <div className="mb-4 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
          {errors.map((e) => <div key={e}>{e}</div>)}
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

      <SourceViewer docs={sourceDocs} />

      <div className="mt-6 rounded-lg border bg-card">
        <div className="flex items-center gap-2 border-b px-5 py-3"><Truck className="h-4 w-4 text-primary" /><h3 className="font-bold">Dados do Transporte</h3><span className="ml-2 font-mono text-xs text-muted-foreground">extraído do CRT {crt?.doc_number ?? "—"}</span></div>
        <div className="grid gap-px bg-border sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: Truck, l: "Placa", v: crt?.vehicle_plate ?? "—" },
            { icon: Building2, l: "Transportadora no CRT", v: crt?.carrier ?? "—" },
            { icon: Building2, l: "Transportadora nos romaneios", v: plCarriers.join(", ") || "—" },
            { icon: MapPin, l: "Origem / Destino", v: `${crt?.origin ?? "—"} → ${crt?.destination ?? "—"}` },
          ].map((d) => (
            <div key={d.l} className="bg-card p-5"><div className="flex items-center gap-2 text-xs text-muted-foreground"><d.icon className="h-3.5 w-3.5" />{d.l}</div><div className="mt-1 font-medium">{d.v}</div></div>
          ))}
        </div>
      </div>

      <div className="mt-6 overflow-hidden rounded-lg border bg-card">
        <div className="flex items-center gap-2 border-b px-5 py-3"><PackageCheck className="h-4 w-4 text-primary" /><h3 className="font-bold">Conciliação de Itens</h3><span className="ml-auto font-mono text-xs text-muted-foreground">quantidades por documento</span></div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-navy text-left text-xs text-navy-foreground"><tr><th className="px-4 py-2.5">NCM</th><th className="px-4 py-2.5">Descrição</th>{KEYS.map((k) => <th key={k} className="px-4 py-2.5 text-center">{LABEL[k]}</th>)}<th className="px-4 py-2.5">Status</th></tr></thead>
            <tbody>
              {items.length === 0 && <tr><td colSpan={8} className="px-4 py-6 text-center text-muted-foreground">Nenhum item com NCM identificado.</td></tr>}
              {items.map((it) => (
                <tr key={it.ncm} className="border-t align-top">
                  <td className="px-4 py-3 font-mono">{it.ncm}</td><td className="px-4 py-3">{it.desc}</td>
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
        <div className="overflow-x-auto border-t">
          <table className="w-full text-sm">
            <thead className="bg-navy text-left text-xs text-navy-foreground"><tr><th className="px-4 py-2.5">Grandeza</th><th className="px-4 py-2.5 text-right">Consolidado INV/PL</th><th className="px-4 py-2.5 text-right">CRT</th><th className="px-4 py-2.5 text-right">DU-E</th><th className="px-4 py-2.5">Status</th></tr></thead>
            <tbody>{consRows.map((r) => <tr key={r.l} className="border-t"><td className="px-4 py-3 font-medium">{r.l}</td><td className="px-4 py-3 text-right font-mono">{r.cons}</td><td className="px-4 py-3 text-right font-mono">{r.crt}</td><td className="px-4 py-3 text-right font-mono">{r.due}</td><td className="px-4 py-3"><Badge s={r.s} /></td></tr>)}</tbody>
          </table>
        </div>
      </div>

      {crt && <RectGuide crtNumber={crt.doc_number ?? "—"} title={title} fields={fields} />}

      <div className="mt-6 rounded-lg border bg-card">
        <div className="flex items-center gap-2 border-b px-5 py-3"><ShieldCheck className="h-4 w-4 text-primary" /><h3 className="font-bold">Relatório Final de Riscos Aduaneiros</h3><span className="ml-auto"><Badge s={overall}>{overall === "ok" ? "Risco Baixo" : overall === "div" ? "Risco Alto" : "Risco Moderado"}</Badge></span></div>
        <div className="divide-y">
          {findings.map((r) => (
            <div key={r.t} className="grid gap-2 px-5 py-4 md:grid-cols-[110px_1fr]">
              <div><Badge s={r.s} /></div>
              <div><div className="font-semibold">{r.t}</div><p className="mt-1 text-sm text-muted-foreground">{r.d}</p><p className="mt-1 text-sm"><span className="font-semibold text-primary">Ação recomendada:</span> {r.a}</p></div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function RectGuide({ crtNumber, title, fields }: { crtNumber: string; title: string; fields: CrtField[] }) {
  const [copied, setCopied] = useState(false);
  const pending = fields.filter((f) => f.status !== "ok");
  const text = ["MINUTA DE RETIFICAÇÃO — CRT Nº " + crtNumber, "Carga: " + title, "", ...pending.map((f) => `CAMPO ${f.campo} — ${f.nome}\n  DE: ${f.atual}\n  PARA: ${f.sugerido}\n  JUSTIFICATIVA: ${f.motivo}`), "", "Solicita-se validar as divergências e retificar os campos acima antes da apresentação da carga no recinto aduaneiro."].join("\n");
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); } catch {
      const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
    }
    setCopied(true); setTimeout(() => setCopied(false), 2500);
  };
  return (
    <div className="mt-6 rounded-lg border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3">
        <FileEdit className="h-4 w-4 text-primary" /><h3 className="font-bold">Guia de Retificação do CRT</h3><span className="font-mono text-xs text-muted-foreground">CRT nº {crtNumber}</span>
        <span className="ml-auto flex items-center gap-2">
          <Badge s={pending.length ? "warn" : "ok"}>{pending.length} campo(s) a retificar</Badge>
          <button onClick={copy} disabled={!pending.length} className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50">
            {copied ? <Check className="h-3.5 w-3.5" /> : <ClipboardCopy className="h-3.5 w-3.5" />}{copied ? "Copiado!" : "Copiar texto de retificação"}
          </button>
        </span>
      </div>
      <div className="divide-y">
        {fields.map((f) => (
          <div key={f.campo} className="grid gap-3 px-5 py-4 lg:grid-cols-[180px_1fr_1fr]">
            <div>
              <div className="flex items-center gap-2"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-navy font-mono text-[11px] text-navy-foreground">{f.campo}</span><span className="text-sm font-semibold">Campo {f.campo}</span></div>
              <div className="mt-1 text-xs text-muted-foreground">{f.nome}</div><div className="mt-2"><Badge s={f.status} /></div>
            </div>
            <div className={`rounded-md border p-3 text-sm ${f.status === "ok" ? "bg-muted/50" : "border-destructive/30 bg-destructive/5"}`}><div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Valor atual no CRT</div><span className={f.status === "ok" ? "" : "font-medium text-destructive"}>{f.atual}</span></div>
            <div className={`rounded-md border p-3 text-sm ${f.status === "ok" ? "bg-muted/50" : "border-success/30 bg-success/5"}`}><div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Valor sugerido</div><span className={f.status === "ok" ? "" : "font-medium text-success"}>{f.sugerido}</span>{f.status !== "ok" && <p className="mt-1 text-xs text-muted-foreground">{f.motivo}</p>}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
