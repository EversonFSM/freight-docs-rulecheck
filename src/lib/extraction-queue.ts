import type { DocKey, FileExtraction } from "./extraction-schema";
import { parseCce, cceFromExtraction } from "./cce";

export type ExtractionJob = { docType: DocKey; file: File };
export type ExtractionFailure = { job: ExtractionJob; message: string; resumable: boolean };
export type QueueResult = { completed: { job: ExtractionJob; result: FileExtraction }[]; failures: ExtractionFailure[]; pending: ExtractionJob[]; resumeAt: number };

export function retryDelay(retryAfter: string | null, attempt: number, now = Date.now(), random = Math.random()) {
  if (retryAfter) {
    const seconds = Number(retryAfter);
    const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(retryAfter) - now;
    if (Number.isFinite(delay)) return Math.max(1000, delay);
  }
  return Math.min(30_000, 2000 * 2 ** attempt) + Math.floor(random * 1000);
}

// This is the only automatic retry layer. Network/stream failures are ambiguous:
// they are never automatically replayed because the upstream may have billed them.
type JobOutcome = { completed?: FileExtraction; failure?: ExtractionFailure; stop?: { resumable: boolean; resumeAt: number } };

// Up to `concurrency` documents run at once (default 2). A stop (credit/access/transient block or
// ambiguous network failure) prevents new jobs from starting; only unfinished jobs from the
// earliest stopped one onwards stay pending for resume.
export async function runExtractionQueue(jobs: ExtractionJob[], options: {
  fetch?: typeof fetch;
  wait?: (ms: number) => Promise<void>;
  now?: () => number;
  onProgress?: (done: number, message: string) => void;
  concurrency?: number;
} = {}): Promise<QueueResult> {
  const send = options.fetch ?? fetch;
  const wait = options.wait ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const now = options.now ?? Date.now;
  const outcomes: (JobOutcome | undefined)[] = [];
  let next = 0, done = 0, stopped = false;

  const processJob = async (job: ExtractionJob): Promise<JobOutcome> => {
    if (job.docType === "nf" && /\.xml$/i.test(job.file.name)) {
      const cce = parseCce(await readText(job.file).catch(() => ""));
      if (cce) return { completed: { docType: "nf", fileName: job.file.name, data: { doc_number: null, issue_date: cce.issuedAt, items: [], referenced_documents: [], nfe_access_keys: [], freight_legs: [] } as unknown as FileExtraction["data"], cce } };
    }
    let runId: string | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const form = new FormData();
      form.append("docType", job.docType);
      form.append("file", job.file);
      let response: Response;
      try {
        response = await send("/api/extract", { method: "POST", body: form, headers: runId ? { "X-Lovable-AIG-Run-ID": runId } : {} });
      } catch {
        return { failure: { job, message: "Falha de conexão; confirme antes de retomar, pois o processamento pode ter ocorrido.", resumable: true }, stop: { resumable: true, resumeAt: 0 } };
      }
      runId ??= response.headers.get("X-Lovable-AIG-Run-ID");
      const body = await response.json().catch(() => ({ error: "Resposta interrompida ou inválida; confirme antes de retomar.", retryable: false }));
      if (response.ok && body.data && body.docType === job.docType) { const r = body as FileExtraction; const cce = r.docType === "nf" ? cceFromExtraction(r.data) : null; return { completed: cce ? { ...r, cce } : r }; }
      const transient = (response.status === 429 || response.status >= 500) && body.retryable === true;
      const delay = transient ? retryDelay(response.headers.get("Retry-After"), attempt, now()) : 0;
      if (transient && attempt < 2 && delay <= 30_000) {
        options.onProgress?.(done, `${job.file.name}: nova tentativa ${attempt + 1}/2 em ${Math.ceil(delay / 1000)} s`);
        await wait(delay);
        continue;
      }
      const resumable = transient || response.status === 402 || ((response.status === 401 || response.status === 403) && body.requiresOwnerAction === true);
      const failure = { job, message: body.error ?? "Falha na extração.", resumable };
      if (transient || [401, 402, 403, 404].includes(response.status)) return { failure, stop: { resumable, resumeAt: transient ? now() + delay : 0 } };
      return { failure };
    }
    return { failure: { job, message: "Falha na extração.", resumable: false } };
  };

  const worker = async () => {
    while (!stopped && next < jobs.length) {
      const index = next++;
      const outcome = await processJob(jobs[index]!);
      outcomes[index] = outcome;
      if (outcome.stop) stopped = true;
      else options.onProgress?.(++done, "");
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(options.concurrency ?? 2, jobs.length)) }, worker));

  const result: QueueResult = { completed: [], failures: [], pending: [], resumeAt: 0 };
  const stopIndex = outcomes.findIndex((o) => o?.stop);
  outcomes.forEach((o, i) => {
    if (o?.completed) result.completed.push({ job: jobs[i]!, result: o.completed });
    if (o?.failure) result.failures.push(o.failure);
  });
  if (stopIndex >= 0) {
    const stop = outcomes[stopIndex]!.stop!;
    result.pending = stop.resumable ? jobs.filter((_, i) => i >= stopIndex && !outcomes[i]?.completed && !(outcomes[i]?.failure && !outcomes[i]?.stop)) : [];
    result.resumeAt = Math.max(0, ...outcomes.map((o) => o?.stop?.resumeAt ?? 0));
  }
  return result;
}
function readText(file: File): Promise<string> {
  if (typeof file.text === "function") return file.text();
  return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result ?? "")); r.onerror = () => reject(r.error); r.readAsText(file); });
}
