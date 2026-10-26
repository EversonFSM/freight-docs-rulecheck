import { useEffect, useMemo, useRef, useState } from "react";
import { FileSearch, Loader2 } from "lucide-react";
import type { DocKey } from "@/lib/extraction-schema";
import { textMatches, type HighlightTerm } from "@/lib/source-highlights";

export type SourceStatus = "ok" | "div" | "warn";
export type SourceField = { label: string; value: string; expected?: string | undefined; s: SourceStatus; terms: HighlightTerm[] };
export type SourceDoc = { id: string; docType: DocKey; label: string; fileName: string; file: File | null; fields: SourceField[] };

type Box = { page: number; left: number; top: number; width: number; height: number; field: number };
type Page = { width: number; height: number; canvas: HTMLCanvasElement };

const tone: Record<SourceStatus, string> = { div: "source-hl-div", warn: "source-hl-warn", ok: "source-hl-ok" };
const dot: Record<SourceStatus, string> = { div: "bg-destructive", warn: "bg-warning", ok: "bg-success" };

function PdfPane({ doc, active, onBoxes }: { doc: SourceDoc; active: number | null; onBoxes: (counts: number[]) => void }) {
  const [pages, setPages] = useState<Page[]>([]);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setState("loading"); setPages([]); setBoxes([]);
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
        pdfjs.GlobalWorkerOptions.workerSrc = worker;
        const pdf = await pdfjs.getDocument({ data: new Uint8Array(await doc.file!.arrayBuffer()) }).promise;
        const out: Page[] = [], found: Box[] = [];
        for (let p = 1; p <= pdf.numPages; p++) {
          const page = await pdf.getPage(p);
          const viewport = page.getViewport({ scale: 1.5 });
          const canvas = document.createElement("canvas");
          canvas.width = viewport.width; canvas.height = viewport.height;
          await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport }).promise;
          const text = await page.getTextContent();
          for (const item of text.items) {
            if (!("str" in item) || !item.str.trim()) continue;
            doc.fields.forEach((f, fi) => {
              if (!f.terms.some((t) => textMatches(item.str, t))) return;
              const tx = pdfjs.Util.transform(viewport.transform, item.transform);
              const h = Math.hypot(tx[2], tx[3]);
              found.push({ page: p - 1, left: tx[4], top: tx[5] - h, width: item.width * viewport.scale, height: h * 1.2, field: fi });
            });
          }
          out.push({ width: viewport.width, height: viewport.height, canvas });
        }
        if (cancelled) return;
        setPages(out); setBoxes(found); setState("ready");
        onBoxes(doc.fields.map((_, i) => found.filter((b) => b.field === i).length));
      } catch (err) {
        (window as unknown as { __pdfErr?: string }).__pdfErr = String((err as Error)?.stack ?? err);
        if (!cancelled) setState("error");
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.id]);

  useEffect(() => {
    if (active == null) return;
    wrap.current?.querySelector<HTMLElement>(`[data-field="${active}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [active]);

  if (state === "error") return <p className="p-6 text-sm text-destructive">Não foi possível abrir este PDF para visualização.</p>;
  return (
    <div ref={wrap} className="source-pane">
      {state === "loading" && <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Abrindo o PDF original…</div>}
      {pages.map((pg, pi) => (
        <div key={pi} className="source-page" style={{ aspectRatio: `${pg.width} / ${pg.height}` }}>
          <img src={pg.canvas.toDataURL()} alt={`Página ${pi + 1} de ${doc.fileName}`} className="h-full w-full" />
          {boxes.filter((b) => b.page === pi && (doc.fields[b.field]?.s !== "ok" || b.field === active)).map((b, i) => (
            <span
              key={i}
              data-field={b.field}
              className={`source-hl ${tone[doc.fields[b.field]?.s ?? "ok"]} ${b.field === active ? "source-hl-active" : ""}`}
              style={{ left: `${(b.left / pg.width) * 100}%`, top: `${(b.top / pg.height) * 100}%`, width: `${(b.width / pg.width) * 100}%`, height: `${(b.height / pg.height) * 100}%` }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

export function SourceViewer({ docs }: { docs: SourceDoc[] }) {
  const usable = useMemo(() => docs.filter((d) => d.fields.length), [docs]);
  const firstDiv = usable.findIndex((d) => d.fields.some((f) => f.s !== "ok"));
  const [sel, setSel] = useState(Math.max(0, firstDiv));
  const [active, setActive] = useState<number | null>(null);
  const [counts, setCounts] = useState<number[]>([]);
  if (!usable.length) return null;
  const doc = usable[Math.min(sel, usable.length - 1)]!;
  const isPdf = !!doc.file && (doc.file.type === "application/pdf" || /\.pdf$/i.test(doc.fileName));

  return (
    <div className="no-print mt-6 overflow-hidden rounded-lg border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3">
        <FileSearch className="h-4 w-4 text-primary" /><h3 className="font-bold">Documento original x auditoria</h3>
        <span className="ml-auto text-xs text-muted-foreground">O arquivo fica só nesta aba e é descartado ao iniciar nova conferência.</span>
      </div>
      <div className="flex gap-1 overflow-x-auto border-b px-3 py-2">
        {usable.map((d, i) => {
          const bad = d.fields.filter((f) => f.s !== "ok").length;
          return (
            <button key={d.id} onClick={() => { setSel(i); setActive(null); setCounts([]); }} className={`source-tab ${i === sel ? "source-tab-active" : ""}`}>
              <span className="font-mono text-[11px] font-bold">{d.label}</span>
              <span className="max-w-40 truncate">{d.fileName}</span>
              {bad > 0 && <span className="rounded bg-destructive/10 px-1.5 text-[11px] font-semibold text-destructive">{bad}</span>}
            </button>
          );
        })}
      </div>
      <div className="grid lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="source-scroll bg-muted">
          {isPdf ? <PdfPane key={doc.id} doc={doc} active={active} onBoxes={setCounts} /> : <p className="p-6 text-sm text-muted-foreground">{doc.file ? "A visualização lado a lado está disponível para PDF. Este arquivo é XML." : "O arquivo original não está mais nesta aba."}</p>}
        </div>
        <ul className="source-scroll divide-y border-l">
          {doc.fields.map((f, i) => (
            <li key={f.label}>
              <button onClick={() => setActive(i)} className={`source-field ${active === i ? "source-field-active" : ""}`}>
                <span className="flex items-center gap-2 text-xs font-semibold"><span className={`h-2 w-2 rounded-full ${dot[f.s]}`} />{f.label}
                  {isPdf && counts.length > 0 && <span className="ml-auto font-normal text-muted-foreground">{counts[i] ? `${counts[i]} trecho(s)` : "não localizado no PDF"}</span>}
                </span>
                <span className="mt-1 block font-mono text-sm">{f.value}</span>
                {f.expected && f.expected !== "—" && f.s !== "ok" && <span className="mt-0.5 block text-xs text-muted-foreground">Esperado: <span className="font-mono text-foreground">{f.expected}</span></span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
