import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Loader2, RotateCcw } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { DocumentDropSlot } from "@/components/DocumentDropSlot";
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
                <DocumentDropSlot
                  key={s.key}
                  label={s.label}
                  file={files[s.key]}
                  disabled={busy}
                  onSelect={(file) => setFiles((current) => ({ ...current, [s.key]: file }))}
                  onRemove={() => setFiles((current) => { const next = { ...current }; delete next[s.key]; return next; })}
                />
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
