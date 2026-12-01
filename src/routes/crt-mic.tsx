import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Loader2, RotateCcw, UploadCloud, X } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { MicMirrorPanel } from "@/components/LiveResults";
import { Button } from "@/components/ui/button";
import { runExtractionQueue } from "@/lib/extraction-queue";
import { crossCrtMic } from "@/lib/import-checks";
import type { ExtractedDoc } from "@/lib/extraction-schema";

export const Route = createFileRoute("/crt-mic")({
  head: () => ({ meta: [{ title: "Cruzamento CRT x MIC — ComexAI" }, { name: "description", content: "Espelhamento final entre o CRT e o MIC / MIC-DTA." }, { property: "og:title", content: "Cruzamento CRT x MIC — ComexAI" }, { property: "og:description", content: "Espelhamento final entre o CRT e o MIC / MIC-DTA." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: CrtMicPage,
});

type Slot = "crt" | "mic";
const SLOTS: { key: Slot; label: string }[] = [{ key: "crt", label: "CRT" }, { key: "mic", label: "MIC / MIC-DTA" }];

function CrtMicPage() {
  const [files, setFiles] = useState<Partial<Record<Slot, File>>>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ crt: ExtractedDoc | undefined; mic: ExtractedDoc | undefined; errors: string[] } | null>(null);

  const run = async () => {
    setBusy(true);
    const jobs = SLOTS.filter((s) => files[s.key]).map((s) => ({ docType: s.key, file: files[s.key]! }));
    const r = await runExtractionQueue(jobs);
    const get = (k: Slot) => r.completed.find((c) => c.job.docType === k)?.result.data;
    setResult({ crt: get("crt"), mic: get("mic"), errors: [...r.failures.map((f) => `${f.job.file.name}: ${f.message}`), ...r.pending.map((j) => `${j.file.name}: não processado, tente novamente.`)] });
    setFiles({}); setBusy(false);
  };

  return (
    <div className="min-h-screen">
      <AppHeader back />
      <main className="mx-auto max-w-4xl px-6 py-10">
        <h1 className="text-3xl font-extrabold tracking-tight">Cruzamento CRT x MIC / MIC-DTA</h1>
        <p className="mt-2 text-muted-foreground">Envie o CRT e o MIC para conferir se o manifesto espelha o conhecimento.</p>
        {!result ? (
          <>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              {SLOTS.map((s) => (
                <div key={s.key} className="rounded-lg border-2 border-dashed bg-card p-5">
                  <p className="font-bold">{s.label}</p>
                  {files[s.key] ? (
                    <p className="mt-3 flex items-center gap-2 text-sm"><span className="min-w-0 truncate">{files[s.key]!.name}</span><button type="button" aria-label={`Remover ${s.label}`} onClick={() => setFiles((f) => { const n = { ...f }; delete n[s.key]; return n; })}><X className="h-4 w-4" /></button></p>
                  ) : (
                    <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm text-primary"><UploadCloud className="h-4 w-4" />Anexar PDF ou imagem
                      <input type="file" accept=".pdf,image/*" className="sr-only" aria-label={`Anexar ${s.label}`} onChange={(e) => { const f = e.target.files?.[0]; if (f) setFiles((p) => ({ ...p, [s.key]: f })); }} />
                    </label>
                  )}
                </div>
              ))}
            </div>
            <Button className="mt-6" disabled={busy || !files.crt || !files.mic} onClick={run}>{busy ? <><Loader2 className="h-4 w-4 animate-spin" />Conferindo…</> : "Cruzar CRT x MIC"}</Button>
          </>
        ) : (
          <>
            {result.errors.length > 0 && <ul className="mt-6 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{result.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
            <MicMirrorPanel checks={result.crt && result.mic ? crossCrtMic(result.crt, result.mic) : []} hasMic={!!result.mic} hasCrt={!!result.crt} />
            <Button variant="outline" className="mt-6" onClick={() => setResult(null)}><RotateCcw className="h-4 w-4" />Nova conferência</Button>
          </>
        )}
      </main>
    </div>
  );
}
