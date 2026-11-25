import logo from "@/assets/comexai_logo.png.asset.json";
import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState, type DragEvent } from "react";
import {
  UploadCloud, CheckCircle2, AlertTriangle, ShieldCheck, Truck, Loader2,
  X, Scale, DollarSign, Link2, Globe2, PackageCheck, MapPin, Building2, RotateCcw,
  ClipboardCopy, Check, FileEdit, Layers,
} from "lucide-react";
import { AuditRules } from "@/components/AuditRules";
import { LiveResults } from "@/components/LiveResults";
import { ReportHeader } from "@/components/ReportHeader";
import { ThemeToggle } from "@/components/ThemeToggle";
import type { FileExtraction } from "@/lib/extraction-schema";
import { Button } from "@/components/ui/button";
import { runExtractionQueue, type ExtractionJob } from "@/lib/extraction-queue";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ComexAI — Auditoria de Documentos Rodoviários" },
      { name: "description", content: "Cruzamento automático de Invoice, Packing List, CRT, NF-e e DU-E para exportação rodoviária." },
      { property: "og:title", content: "ComexAI — Auditoria de Documentos Rodoviários" },
      { property: "og:description", content: "Conferência inteligente de documentos de comércio exterior no modal rodoviário." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

type DocKey = "invoice" | "packing" | "crt" | "nf" | "due";
const DOCS: { key: DocKey; n: number; title: string; sub: string; accept: string; formats: string }[] = [
  { key: "invoice", n: 1, title: "Commercial Invoice", sub: "Fatura comercial", accept: ".pdf,.xlsx,.xls,.csv", formats: "PDF, Excel ou CSV" },
  { key: "packing", n: 2, title: "Packing List", sub: "Romaneio de carga", accept: ".pdf,.xlsx,.xls,.csv", formats: "PDF, Excel ou CSV" },
  { key: "crt", n: 3, title: "CRT", sub: "Opcional · Conhecimento Rodoviário", accept: ".pdf", formats: "PDF" },
  { key: "nf", n: 4, title: "Nota Fiscal", sub: "NF-e de exportação", accept: ".pdf,.xml", formats: "PDF ou XML" },
  { key: "due", n: 5, title: "DU-E", sub: "Opcional · Declaração Única de Exportação", accept: ".pdf,.xml", formats: "PDF ou XML" },
];

const fmtSize = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(2)} MB`);

function Dropzone({ doc, files, onAdd, onRemove }: { doc: (typeof DOCS)[number]; files: File[]; onAdd: (f: File[]) => void; onRemove: (i: number) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const exts = doc.accept.split(",");
  const filter = (list: FileList | null) => Array.from(list ?? []).filter((f) => exts.some((x) => f.name.toLowerCase().endsWith(x)));
  const onDrop = (e: DragEvent) => {
    e.preventDefault(); setOver(false);
    const fs = filter(e.dataTransfer.files);
    if (fs.length) onAdd(fs);
  };
  const has = files.length > 0;
  const total = files.reduce((s, f) => s + f.size, 0);
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      onClick={() => ref.current?.click()}
      className={`relative flex min-h-48 cursor-pointer flex-col rounded-lg border-2 border-dashed p-4 transition-colors ${
        over ? "border-primary bg-accent" : has ? "border-success bg-success/5" : "border-border bg-card hover:border-primary/60 hover:bg-accent/40"
      }`}
    >
      <input ref={ref} type="file" multiple accept={doc.accept} className="hidden" onChange={(e) => { const fs = filter(e.target.files); if (fs.length) onAdd(fs); e.target.value = ""; }} />
      <div className="flex items-start justify-between">
        <span className="flex h-7 w-7 items-center justify-center rounded bg-navy font-mono text-xs text-navy-foreground">{doc.n}</span>
        <span className="rounded bg-muted px-2 py-0.5 font-mono text-[10px] uppercase text-muted-foreground">{doc.formats} · múltiplos</span>
      </div>
      <div className="mt-3">
        <h3 className="text-sm font-bold">{doc.title}</h3>
        <p className="text-xs text-muted-foreground">{doc.sub}</p>
      </div>
      {has && (
        <ul className="mt-3 max-h-40 space-y-1.5 overflow-y-auto" onClick={(e) => e.stopPropagation()}>
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded bg-card p-2 text-xs ring-1 ring-success/30">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
              <span className="min-w-0 flex-1">
                <span className="block truncate" title={f.name}>{f.name}</span>
                <span className="font-mono text-[10px] text-muted-foreground">{fmtSize(f.size)}</span>
              </span>
              <button onClick={() => onRemove(i)} className="shrink-0 text-muted-foreground hover:text-destructive" aria-label={`Remover ${f.name}`}>
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-auto pt-3">
        <div className="flex flex-col items-center gap-1 text-center text-xs text-muted-foreground">
          <UploadCloud className="h-5 w-5 text-primary" />
          <span>{has ? <>Adicionar mais · <b className="text-foreground">{files.length} arquivo(s), {fmtSize(total)}</b></> : <>Arraste aqui ou <b className="text-primary">clique</b></>}</span>
        </div>
      </div>
    </div>
  );
}

type St = "ok" | "div" | "warn";
const Badge = ({ s, children }: { s: St; children?: React.ReactNode }) => {
  const cls = s === "ok" ? "bg-success/12 text-success ring-success/30" : s === "div" ? "bg-destructive/10 text-destructive ring-destructive/30" : "bg-warning/15 text-warning-foreground ring-warning/40";
  return <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ring-1 ${cls}`}>{children ?? (s === "ok" ? "Conforme" : s === "div" ? "Divergente" : "Atenção")}</span>;
};

const ITEMS = [
  { ncm: "8203.20.10", desc: "Alicates", refs: ["Relacionado", "Relacionado", "Declarado", "Relacionado", "Relacionado"], s: "ok" as St },
  { ncm: "8205.59.00", desc: "Chaves hexagonais", refs: ["Relacionado", "Relacionado", "Declarado", "Relacionado", "Relacionado"], s: "ok" as St },
  { ncm: "8203.10.10", desc: "Limas", refs: ["Relacionado", "Relacionado", "Declarado", "Relacionado", "Relacionado"], s: "ok" as St },
];
const DOC_LABELS = ["INV", "PL", "CRT", "NF", "DU-E"];

type CrtField = {
  campo: number;
  nome: string;
  atual: string;
  sugerido: string;
  motivo: string;
  status: St;
};
const CRT_FIELDS: CrtField[] = [
  { campo: 3, nome: "Transportador", atual: "BBM Logística S.A.", sugerido: "Validar entre BBM Logística S.A. e Transportes e Logística ET Eireli", motivo: "O CRT identifica a BBM, enquanto os dois romaneios identificam a Transportes e Logística ET Eireli.", status: "div" },
  { campo: 11, nome: "Volumes, Mercadorias, NCM, ONU e Classe de Risco", atual: "4 volumes — Alicates, Chaves Hexagonais e Limas — NCM 8203.20.10, 8205.59.00 e 8203.10.10 · ONU e Classe de Risco não informados", sugerido: "Preservar volumes/NCM e confirmar se há declaração de Número da ONU e Classe de Risco nos documentos do produto", motivo: "Volumes e NCMs estão consistentes; a ausência de ONU e Classe de Risco não comprova carga não perigosa. Não preencher esses dados por inferência.", status: "warn" },
  { campo: 12, nome: "Peso Bruto (P.B.) e Peso Líquido (P.L.) em kg", atual: "P.B. 727,000 kg · P.L. 598,388 kg", sugerido: "P.B. 727,000 kg · P.L. 598,388 kg", motivo: "Pesos 100% alinhados à soma dos dois Packing Lists.", status: "ok" },
  { campo: 13, nome: "Volume em m³ (Cubagem)", atual: "2,90500 m³", sugerido: "2,90500 m³", motivo: "Cubagem alinhada à soma dos dois Packing Lists.", status: "ok" },
  { campo: 14, nome: "Valor da Mercadoria e Moeda (Incoterm)", atual: "FCA US$ 43.110,48", sugerido: "FCA US$ 43.110,48", motivo: "Valor, moeda e Incoterm estão consistentes.", status: "ok" },
  { campo: 15, nome: "Frete / Custos a pagar (Incoterm)", atual: "Forma de frete a confirmar no CRT", sugerido: "Freight Collect (frete a pagar no destino)", motivo: "Incoterm FCA: Campo 15 deve indicar Freight Collect; Campo 19 e desdobramento do Campo 22 cobrados do importador. Se o CRT indicar frete pago na origem, verificar o contrato de frete / matriz de custos.", status: "warn" },
  { campo: 17, nome: "Documentos Anexos (Faturas, Romaneios, DU-E)", atual: "Invoice 8201547562", sugerido: "Invoice 8201547562 · Packing Lists 879656052 e 879595863 · DU-E vinculada", motivo: "O CRT cita somente a fatura e não referencia os dois Packing Lists.", status: "warn" },
  { campo: 18, nome: "Instruções sobre Formalidades de Alfândega", atual: "Aduana de saída/fronteira: Chuí-BR / Chuy", sugerido: "Aduana de saída/fronteira: Chuí-BR / Chuy", motivo: "Aduana de saída/fronteira identificada corretamente.", status: "ok" },
  { campo: 22, nome: "Declarações e Observações (Memória de cálculo do frete)", atual: "Desdobramento do frete: trecho nacional São Paulo x fronteira e trecho internacional até o destino", sugerido: "Soma dos trechos = Campo 15 (Frete/Custos a pagar) · trecho internacional = Campo 19 (Frete Externo)", motivo: "Conferir a memória de cálculo: os valores dos trechos devem somar o Campo 15 e o trecho internacional deve coincidir com o Campo 19.", status: "warn" },
];

function buildRectificationText() {
  const lines = CRT_FIELDS.filter((f) => f.status !== "ok").map(
    (f) => `CAMPO ${f.campo} — ${f.nome}\n  DE: ${f.atual}\n  PARA: ${f.sugerido}\n  JUSTIFICATIVA: ${f.motivo}`
  );
  return [
    "MINUTA DE RETIFICAÇÃO — CRT Nº BR358830502",
    "Carga: Apex Tool Group / Coimfer S.A.",
    "",
    ...lines,
    "",
    "Solicita-se validar as divergências e retificar os campos acima antes da apresentação da carga no recinto aduaneiro.",
  ].join("\n");
}

function CrtRectificationGuide() {
  const [copied, setCopied] = useState(false);
  const pending = CRT_FIELDS.filter((f) => f.status !== "ok").length;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(buildRectificationText());
    } catch {
      const ta = document.createElement("textarea");
      ta.value = buildRectificationText();
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };
  return (
    <div className="mt-6 rounded-lg border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3">
        <FileEdit className="h-4 w-4 text-primary" />
        <h3 className="font-bold">Guia de Retificação do CRT</h3>
        <span className="font-mono text-xs text-muted-foreground">CRT nº BR358830502</span>
        <span className="ml-auto flex items-center gap-2">
          <Badge s="warn">{pending} campo{pending !== 1 && "s"} a retificar</Badge>
          <button
            onClick={copy}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <ClipboardCopy className="h-3.5 w-3.5" />}
            {copied ? "Copiado!" : "Copiar texto de retificação"}
          </button>
        </span>
      </div>
      <div className="divide-y">
        {CRT_FIELDS.map((f) => (
          <div key={f.campo} className="grid gap-3 px-5 py-4 lg:grid-cols-[180px_1fr_1fr]">
            <div>
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-navy font-mono text-[11px] text-navy-foreground">{f.campo}</span>
                <span className="text-sm font-semibold">Campo {f.campo}</span>
              </div>
              <div className="mt-1 text-xs text-muted-foreground">{f.nome}</div>
              <div className="mt-2"><Badge s={f.status} /></div>
            </div>
            <div className={`rounded-md border p-3 text-sm ${f.status === "ok" ? "bg-muted/50" : "bg-destructive/5 border-destructive/30"}`}>
              <div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Valor atual no CRT</div>
              <span className={f.status === "ok" ? "" : "font-medium text-destructive"}>{f.atual}</span>
            </div>
            <div className={`rounded-md border p-3 text-sm ${f.status === "ok" ? "bg-muted/50" : "bg-success/5 border-success/30"}`}>
              <div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Valor sugerido</div>
              <span className={f.status === "ok" ? "" : "font-medium text-success"}>{f.sugerido}</span>
              {f.status !== "ok" && <p className="mt-1 text-xs text-muted-foreground">{f.motivo}</p>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const INVOICES = [
  { id: "8201547562", usd: 43110.48 },
];
const PACKINGS = [
  { id: "879656052", vol: 1, net: 38.412, gross: 106, cbm: 0.388 },
  { id: "879595863", vol: 3, net: 559.976, gross: 621, cbm: 2.517 },
];

function Consolidation() {
  const invUsd = INVOICES.reduce((s, i) => s + i.usd, 0);
  const plGross = PACKINGS.reduce((s, i) => s + i.gross, 0);
  const plNet = PACKINGS.reduce((s, i) => s + i.net, 0);
  const plVol = PACKINGS.reduce((s, i) => s + i.vol, 0);
  const plCbm = PACKINGS.reduce((s, i) => s + i.cbm, 0);
  const n = (v: number, d = 0) => v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
  const rows: { l: string; cons: string; crt: string; due: string; s: St }[] = [
    { l: "Valor total (USD)", cons: n(invUsd, 2), crt: n(43110.48, 2), due: "Conforme", s: "ok" },
    { l: "Peso bruto (kg)", cons: n(plGross, 3), crt: n(727, 3), due: "—", s: "ok" },
    { l: "Peso líquido (kg)", cons: n(plNet, 3), crt: n(598.388, 3), due: "—", s: "ok" },
    { l: "Volumes", cons: n(plVol), crt: n(4), due: "—", s: "ok" },
    { l: "Cubagem (m³)", cons: n(plCbm, 3), crt: n(2.905, 3), due: "—", s: "ok" },
  ];
  return (
    <div className="mt-6 overflow-hidden rounded-lg border bg-card">
      <div className="flex items-center gap-2 border-b px-5 py-3">
        <Layers className="h-4 w-4 text-primary" /><h3 className="font-bold">Consolidação de Faturas e Packing Lists</h3>
        <span className="ml-auto font-mono text-xs text-muted-foreground">{INVOICES.length} invoices · {PACKINGS.length} packing lists vs CRT e DU-E</span>
      </div>
      <div className="grid gap-px bg-border md:grid-cols-2">
        <div className="bg-card p-5">
          <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">Commercial Invoices</p>
          {INVOICES.map((i) => (
            <div key={i.id} className="flex justify-between border-b py-1.5 font-mono text-sm last:border-0"><span>{i.id}</span><span>USD {n(i.usd, 2)}</span></div>
          ))}
          <div className="mt-2 flex justify-between font-mono text-sm font-bold"><span>Total</span><span>USD {n(invUsd, 2)}</span></div>
        </div>
        <div className="bg-card p-5">
          <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">Packing Lists</p>
          {PACKINGS.map((p) => (
            <div key={p.id} className="flex justify-between gap-3 border-b py-1.5 font-mono text-sm last:border-0"><span>#{p.id}</span><span className="text-right">{p.vol} vol · PB {n(p.gross, 3)} kg · PL {n(p.net, 3)} kg · {n(p.cbm, 3)} m³</span></div>
          ))}
          <div className="mt-2 flex justify-between gap-3 font-mono text-sm font-bold"><span>Total</span><span className="text-right">{plVol} vol · PB {n(plGross, 3)} kg · PL {n(plNet, 3)} kg · {n(plCbm, 3)} m³</span></div>
        </div>
      </div>
      <div className="overflow-x-auto border-t">
        <table className="w-full text-sm">
          <thead className="bg-navy text-left text-xs text-navy-foreground">
            <tr><th className="px-4 py-2.5">Grandeza</th><th className="px-4 py-2.5 text-right">Consolidado INV/PL</th><th className="px-4 py-2.5 text-right">CRT</th><th className="px-4 py-2.5 text-right">DU-E</th><th className="px-4 py-2.5">Status</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.l} className="border-t">
                <td className="px-4 py-3 font-medium">{r.l}</td>
                <td className="px-4 py-3 text-right font-mono">{r.cons}</td>
                <td className={`px-4 py-3 text-right font-mono ${r.crt !== r.cons && r.crt !== "—" ? "text-destructive" : ""}`}>{r.crt}</td>
                <td className={`px-4 py-3 text-right font-mono ${r.due !== r.cons ? "text-destructive" : ""}`}>{r.due}</td>
                <td className="px-4 py-3"><Badge s={r.s} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Results({ onReset }: { onReset: () => void }) {
  const metrics = [
    { icon: AlertTriangle, label: "Status da Carga", value: "Atenção", note: "4 pontos a validar", s: "warn" as St },
    { icon: Scale, label: "Pesos P.B. / P.L.", value: "727 / 598,388 kg", note: "100% alinhados aos romaneios", s: "ok" as St },
    { icon: PackageCheck, label: "Volumes / Cubagem", value: "4 / 2,905 m³", note: "Consolidado dos 2 Packing Lists", s: "ok" as St },
    { icon: DollarSign, label: "Valor da Mercadoria", value: "US$ 43.110,48", note: "FCA — consistente", s: "ok" as St },
    { icon: MapPin, label: "Frete (Campos 15/19/22)", value: "A conferir", note: "Soma dos trechos vs Campo 15 e 19", s: "warn" as St },
  ];
  const ring = { ok: "border-l-success", div: "border-l-destructive", warn: "border-l-warning" };
  return (
    <section className="audit-report mt-10 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <ReportHeader title="Apex Tool Group / Coimfer S.A." crtNumber="BR358830502" status="Atenção" onReset={onReset} demo exporter="Apex Tool Group" importer="Coimfer S.A." />

      <div className="report-metrics grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {metrics.map((m) => (
          <div key={m.label} className={`rounded-lg border border-l-4 bg-card p-4 ${ring[m.s]}`}>
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              {m.label} <m.icon className="h-4 w-4" />
            </div>
            <div className="mt-2 font-display text-xl font-extrabold">{m.value}</div>
            <div className="mt-1 text-xs text-muted-foreground">{m.note}</div>
            <div className="mt-2"><Badge s={m.s} /></div>
          </div>
        ))}
      </div>

      <div className="mt-6 rounded-lg border bg-card">
        <div className="flex items-center gap-2 border-b px-5 py-3">
          <Truck className="h-4 w-4 text-primary" /><h3 className="font-bold">Dados do Transporte</h3>
          <span className="ml-2 font-mono text-xs text-muted-foreground">extraído do CRT nº BR358830502</span>
        </div>
        <div className="grid gap-px bg-border sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: Truck, l: "CRT", v: "BR358830502" },
            { icon: Building2, l: "Transportadora no CRT", v: "BBM Logística S.A." },
            { icon: Building2, l: "Transportadora nos romaneios", v: "Transportes e Logística ET Eireli" },
            { icon: MapPin, l: "Aduana de saída (Campo 18)", v: "Chuí-BR / Chuy" },
          ].map((d) => (
            <div key={d.l} className="bg-card p-5">
              <div className="flex items-center gap-2 text-xs text-muted-foreground"><d.icon className="h-3.5 w-3.5" />{d.l}</div>
              <div className="mt-1 font-medium">{d.v}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-6 overflow-hidden rounded-lg border bg-card">
        <div className="flex items-center gap-2 border-b px-5 py-3">
          <PackageCheck className="h-4 w-4 text-primary" /><h3 className="font-bold">Conciliação de Itens</h3>
          <span className="ml-auto font-mono text-xs text-muted-foreground">{DOC_LABELS.join(" · ")}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-navy text-left text-xs text-navy-foreground">
              <tr>
                <th className="px-4 py-2.5">NCM</th><th className="px-4 py-2.5">Descrição</th>
                {DOC_LABELS.map((label) => <th key={label} className="px-4 py-2.5 text-center">{label}</th>)}
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody>
              {ITEMS.map((it) => (
                <tr key={it.ncm} className="border-t align-top">
                  <td className="px-4 py-3 font-mono">{it.ncm}</td>
                  <td className="px-4 py-3">{it.desc}</td>
                  {it.refs.map((ref, i) => <td key={DOC_LABELS[i]} className="px-4 py-3 text-center"><span className="rounded bg-success/10 px-2 py-1 text-xs font-medium text-success">{ref}</span></td>)}
                  <td className="px-4 py-3"><Badge s={it.s} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Consolidation />

      <CrtRectificationGuide />

      <div className="mt-6 rounded-lg border bg-card">
        <div className="flex items-center gap-2 border-b px-5 py-3">
          <ShieldCheck className="h-4 w-4 text-primary" /><h3 className="font-bold">Relatório Final de Riscos Aduaneiros</h3>
          <span className="ml-auto"><Badge s="warn">Risco Moderado</Badge></span>
        </div>
        <div className="divide-y">
          {[
            { s: "div" as St, t: "Transportadora divergente", d: "O Campo 3 do CRT identifica BBM Logística S.A.; os Packing Lists identificam Transportes e Logística ET Eireli.", a: "Confirmar a transportadora responsável e retificar o documento divergente." },
            { s: "warn" as St, t: "Documentos anexos incompletos no Campo 17", d: "O CRT cita somente a Invoice 8201547562 e omite os Packing Lists 879656052 e 879595863.", a: "Incluir a referência dos dois romaneios no Campo 17." },
            { s: "warn" as St, t: "Alerta Incoterm FCA x forma de frete", d: "Pela matriz Incoterms 2020, FCA (US$ 43.110,48) exige Freight Collect no Campo 15, com Campo 19 e desdobramento do Campo 22 por conta do importador.", a: "Confirmar a forma de frete no CRT; havendo frete pago na origem, verificar o contrato de frete / matriz de custos." },
            { s: "warn" as St, t: "Memória de cálculo do frete (Campo 22)", d: "O Campo 22 desdobra o frete em trecho nacional (até a fronteira) e trecho internacional. A soma deve bater com o Campo 15 e o trecho internacional com o Campo 19 (Frete Externo).", a: "Conferir os valores de cada trecho contra os Campos 15 e 19." },
            { s: "ok" as St, t: "Pesos e cubagem consistentes", d: "Os totais do CRT — P.B. 727,000 kg, P.L. 598,388 kg e 2,90500 m³ — correspondem exatamente à soma dos dois Packing Lists.", a: "Nenhuma ação necessária." },
            { s: "ok" as St, t: "Mercadorias, NCM e valor consistentes", d: "Os três NCMs estão relacionados e o valor FCA de US$ 43.110,48 está consistente.", a: "Nenhuma ação necessária." },
            { s: "warn" as St, t: "Produtos perigosos — Número da ONU e Classe de Risco", d: "Esses dados não foram informados no caso Apex. A ausência de declaração não permite concluir se a carga é perigosa.", a: "Confirmar na documentação do produto e, se aplicável, declarar os dados no Campo 11 do CRT, sem inferir pelo NCM." },
          ].map((r) => (
            <div key={r.t} className="grid gap-2 px-5 py-4 md:grid-cols-[110px_1fr]">
              <div><Badge s={r.s} /></div>
              <div>
                <div className="font-semibold">{r.t}</div>
                <p className="mt-1 text-sm text-muted-foreground">{r.d}</p>
                <p className="mt-1 text-sm"><span className="font-semibold text-primary">Ação recomendada:</span> {r.a}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Index() {
  const [files, setFiles] = useState<Partial<Record<DocKey, File[]>>>({});
  const [phase, setPhase] = useState<"idle" | "loading" | "done">("idle");
  const [live, setLive] = useState<{ extractions: FileExtraction[]; errors: string[] } | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const busy = useRef(false);
  const submittedCounts = useRef({ nf: 0, due: 0 });
  const completed = useRef<{ result: FileExtraction; file: File }[]>([]);
  const [pending, setPending] = useState<ExtractionJob[]>([]);
  const [retryMessage, setRetryMessage] = useState("");
  const [resumeAt, setResumeAt] = useState(0);
  const [retainedErrors, setRetainedErrors] = useState<string[]>([]);
  const [mode, setMode] = useState<"draft" | "audit">("draft");
  const visibleDocs = mode === "draft" ? DOCS.filter((d) => d.key !== "crt" && d.key !== "due") : DOCS;
  const count = visibleDocs.filter((d) => (files[d.key]?.length ?? 0) > 0).length;

  const reset = () => {
    submittedCounts.current = { nf: 0, due: 0 };
    completed.current = [];
    setPending([]); setFiles({}); setLive(null); setRetainedErrors([]); setRetryMessage(""); setResumeAt(0); setPhase("idle");
  };
  const start = async (resume = false) => {
    if (busy.current) return;
    if (resume && Date.now() < resumeAt) {
      setRetryMessage(`Aguarde até ${new Date(resumeAt).toLocaleTimeString("pt-BR")} para retomar.`);
      return;
    }
    busy.current = true;
    const jobs = resume ? pending : visibleDocs.flatMap((d) => (files[d.key] ?? []).map((file) => ({ docType: d.key, file })));
    if (!resume) { completed.current = []; setRetainedErrors([]); submittedCounts.current = { nf: files.nf?.length ?? 0, due: mode === "audit" ? files.due?.length ?? 0 : 0 }; }
    setRetryMessage(""); setPending([]);
    setPhase("loading");
    if (!jobs.length) {
      setLive(null);
      setTimeout(() => { setPhase("done"); busy.current = false; }, 1500);
      return;
    }
    setProgress({ done: 0, total: jobs.length });
    const result = await runExtractionQueue(jobs, { onProgress: (done, message) => { setProgress({ done, total: jobs.length }); setRetryMessage(message); } });
    completed.current.push(...result.completed.map((c) => ({ result: c.result, file: c.job.file })));
    const permanent = [...(resume ? retainedErrors : []), ...result.failures.filter((f) => !f.resumable).map((f) => `${f.job.file.name}: ${f.message}`)];
    setRetainedErrors(permanent);
    setPending(result.pending); setResumeAt(result.resumeAt); setRetryMessage("");
    // Pending files stay in this tab only for resume; originals are discarded after the audit.
    setFiles(Object.fromEntries(DOCS.map((d) => [d.key, result.pending.filter((j) => j.docType === d.key).map((j) => j.file)])));
    setLive({ extractions: completed.current.map((c) => c.result), errors: [...permanent, ...result.failures.filter((f) => f.resumable).map((f) => `${f.job.file.name}: ${f.message}`), ...(result.pending.length ? [`Conferência incompleta: ${result.pending.length} arquivo(s) aguardando retomada.`] : [])] });
    setPhase("done");
    busy.current = false;
  };

  return (
    <div className="min-h-screen">
      <header className="bg-navy text-navy-foreground">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-6 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-card p-1 shadow-sm"><img src={logo.url} alt="ComexAI" className="h-full w-auto object-contain" /></div>
          <span className="font-display text-lg font-extrabold">Comex<span className="text-brand-tint">AI</span></span>
          <span className="ml-3 hidden rounded border border-navy-foreground/20 px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider opacity-80 sm:inline">Modal Rodoviário</span>
          <ThemeToggle className="ml-auto" />
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-10">
        <div className="max-w-2xl">
          <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">Auditoria e cruzamento de documentos de exportação rodoviária</h1>
          <p className="mt-2 text-muted-foreground">Comece com a Commercial Invoice, o Packing List e a NF-e do cliente. O ComexAI cruza os dados e monta o Draft do CRT; CRT e DU-E são opcionais, para conferência quando já existirem.</p>
        </div>

        <div className="mt-6 flex items-start gap-3 rounded-lg border border-l-4 border-l-brand-tint bg-card p-4 text-sm text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-brand-tint" />
          <p><b className="text-foreground">Privacidade:</b> o servidor processa os arquivos apenas em memória, sem gravá-los. Os originais ficam somente nesta aba, para retomada, e são descartados ao iniciar nova conferência ou fechar a aba.</p>
        </div>

        <AuditRules />

        <div role="tablist" aria-label="Modo de trabalho" className="mt-6 inline-flex rounded-lg border bg-card p-1">
          {([["draft", "Elaborar novo CRT", "Invoice · Packing List · NF-e"], ["audit", "Auditar CRT emitido", "5 documentos"]] as const).map(([k, label, hint]) => (
            <button key={k} type="button" role="tab" aria-selected={mode === k} disabled={phase === "loading" || pending.length > 0} onClick={() => setMode(k)}
              className={`rounded-md px-4 py-2 text-left text-sm transition ${mode === k ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground hover:text-foreground"}`}>
              <span className="block font-semibold">{label}</span><span className="block text-[11px] opacity-80">{hint}</span>
            </button>
          ))}
        </div>

        <fieldset disabled={phase === "loading" || pending.length > 0} className={`mt-4 grid gap-4 sm:grid-cols-2 disabled:pointer-events-none ${mode === "draft" ? "lg:grid-cols-3" : "lg:grid-cols-5"}`}>
          {visibleDocs.map((d) => (
            <Dropzone key={d.key} doc={d} files={files[d.key] ?? []} onAdd={(fs) => setFiles((p) => ({ ...p, [d.key]: [...(p[d.key] ?? []), ...fs] }))} onRemove={(i) => setFiles((p) => ({ ...p, [d.key]: (p[d.key] ?? []).filter((_, j) => j !== i) }))} />
          ))}
        </fieldset>

        <div className="mt-6 flex flex-col items-center gap-2">
          <Button
            onClick={() => start(pending.length > 0)}
            disabled={phase === "loading" || (phase === "done" && !pending.length && live !== null)}
            className="inline-flex items-center gap-2 rounded-md bg-primary px-8 py-4 font-display text-base font-bold text-primary-foreground shadow-lg shadow-primary/25 transition hover:bg-primary/90 disabled:opacity-70"
          >
            {phase === "loading" ? <Loader2 className="h-5 w-5 animate-spin" /> : <Truck className="h-5 w-5" />}
            {phase === "loading" ? "Conferindo documentos..." : pending.length ? "Retomar arquivos pendentes" : "Iniciar Conferência Rodoviária"}
          </Button>
          {pending.length > 0 && <p className="text-center text-sm text-warning-foreground">{pending.length} arquivo(s) preservado(s) nesta aba. Retome após resolver o bloqueio; documentos concluídos não serão reenviados.</p>}
          {resumeAt > 0 && pending.length > 0 && <p className="text-xs text-muted-foreground">Retomada disponível a partir de {new Date(resumeAt).toLocaleTimeString("pt-BR")}.</p>}
          {retryMessage && <p role="status" className="text-center text-sm text-muted-foreground">{retryMessage}</p>}
          <span className="text-xs text-muted-foreground">{count}/{visibleDocs.length} categorias com arquivos{count === 0 && " · sem arquivos, exibe a demonstração Apex Tool Group"}</span>
        </div>

        {phase === "loading" && (
          <div className="mt-10 flex flex-col items-center gap-4 rounded-lg border bg-card py-14">
            <div className="h-14 w-14 animate-spin rounded-full border-4 border-muted border-t-primary" />
            <p className="font-medium">Extraindo dados com IA e cruzando documentos...</p>
            {progress.total > 0 && <p className="font-mono text-xs">{progress.done}/{progress.total} arquivos processados</p>}
            <p className="text-xs text-muted-foreground">Invoice · Packing List · CRT · NF-e · DU-E</p>
          </div>
        )}
        {phase === "done" && (live ? <LiveResults extractions={live.extractions} errors={live.errors} onReset={reset} submittedCounts={submittedCounts.current} mode={mode} /> : <Results onReset={reset} />)}
      </main>
    </div>
  );
}
