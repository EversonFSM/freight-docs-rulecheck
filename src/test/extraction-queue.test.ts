import { describe, expect, it, vi } from "vitest";
import { retryDelay, runExtractionQueue, type ExtractionJob } from "@/lib/extraction-queue";

const jobs: ExtractionJob[] = ["primeiro.xml", "segundo.xml", "terceiro.xml"].map((name) => ({ docType: "nf", file: new File(["<xml/>"], name, { type: "application/xml" }) }));
const ok = () => Response.json({ docType: "nf", fileName: "teste.xml", data: { doc_number: "42" } });
const fail = (status: number, retryable = false, headers?: HeadersInit) => Response.json({ error: "Motivo seguro", retryable }, { status, headers: headers ?? {} });

describe("Controlled extraction recovery", () => {
  it("waits before retrying 429, respects Retry-After and sends the same file", async () => {
    const send = vi.fn().mockResolvedValueOnce(fail(429, true, { "Retry-After": "3" })).mockResolvedValueOnce(ok());
    const wait = vi.fn(async () => { expect(send).toHaveBeenCalledTimes(1); });
    const result = await runExtractionQueue(jobs.slice(0, 1), { concurrency: 1, fetch: send, wait });
    expect(wait).toHaveBeenCalledWith(3000);
    expect(send).toHaveBeenCalledTimes(2);
    expect(result.completed).toHaveLength(1);
    for (const call of send.mock.calls) expect(call[1].body.get("file").name).toBe("primeiro.xml");
  });
  it("caps transient failures at three calls and pauses the entire queue", async () => {
    const send = vi.fn().mockImplementation(async () => fail(503, true));
    const result = await runExtractionQueue(jobs, { concurrency: 1, fetch: send, wait: async () => {}, now: () => 1000 });
    expect(send).toHaveBeenCalledTimes(3);
    expect(result.pending).toEqual(jobs);
    expect(result.resumeAt).toBeGreaterThan(1000);
  });
  it("pauses on exhausted credits without replaying successful documents on resume", async () => {
    const send = vi.fn().mockResolvedValueOnce(ok()).mockResolvedValueOnce(fail(402));
    const result = await runExtractionQueue(jobs, { concurrency: 1, fetch: send });
    expect(send).toHaveBeenCalledTimes(2);
    expect(result.completed).toHaveLength(1);
    expect(result.pending).toEqual(jobs.slice(1));
    expect(result.pending[0]?.file).toBe(jobs[1]?.file);
    const resumed = vi.fn().mockImplementation(async () => ok());
    await runExtractionQueue(result.pending, { concurrency: 1, fetch: resumed });
    expect(resumed).toHaveBeenCalledTimes(2);
    expect(resumed.mock.calls[0]?.[1].body.get("file").name).toBe("segundo.xml");
  });
  it.each([400, 401, 403, 404, 422])("never retries terminal status %i", async (status) => {
    const send = vi.fn().mockResolvedValue(fail(status));
    const result = await runExtractionQueue(jobs.slice(0, 1), { concurrency: 1, fetch: send });
    expect(send).toHaveBeenCalledTimes(1);
    expect(result.pending).toHaveLength(0);
    expect(result.failures[0]?.message).toBe("Motivo seguro");
  });
  it("keeps pending files resumable when the API key is invalid, without retrying", async () => {
    const keyProblem = () => Response.json({ error: "Chave inválida", retryable: false, requiresOwnerAction: true }, { status: 401 });
    const send = vi.fn().mockImplementation(keyProblem);
    const result = await runExtractionQueue(jobs, { concurrency: 1, fetch: send });
    expect(send).toHaveBeenCalledTimes(1);
    expect(result.failures[0]?.resumable).toBe(true);
    expect(result.pending).toEqual(jobs);
    const resumed = vi.fn().mockImplementation(async () => ok());
    const after = await runExtractionQueue(result.pending, { concurrency: 1, fetch: resumed });
    expect(resumed).toHaveBeenCalledTimes(3);
    expect(after.completed).toHaveLength(3);
  });
  it("does not replay ambiguous network failures", async () => {
    const send = vi.fn().mockRejectedValue(new Error("network"));
    const result = await runExtractionQueue(jobs, { concurrency: 1, fetch: send });
    expect(send).toHaveBeenCalledTimes(1);
    expect(result.pending).toEqual(jobs);
  });
  it("does not retry invalid or interrupted successful responses", async () => {
    const send = vi.fn().mockResolvedValue(new Response("broken"));
    await runExtractionQueue(jobs.slice(0, 1), { concurrency: 1, fetch: send });
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("parks long Retry-After instead of sending another request early", async () => {
    const send = vi.fn().mockResolvedValue(fail(429, true, { "Retry-After": "120" }));
    const result = await runExtractionQueue(jobs, { concurrency: 1, fetch: send, now: () => 1000 });
    expect(send).toHaveBeenCalledTimes(1);
    expect(result.resumeAt).toBe(121000);
  });
  it("uses exponential backoff and accepts HTTP-date Retry-After", () => {
    expect(retryDelay(null, 0, 0, 0)).toBe(2000);
    expect(retryDelay(null, 1, 0, 0)).toBe(4000);
    expect(retryDelay("Thu, 01 Jan 1970 00:01:00 GMT", 0, 0, 0)).toBe(60000);
  });
  it("processa 2 documentos ao mesmo tempo", async () => {
    let active = 0, peak = 0;
    const send = vi.fn().mockImplementation(async () => { active++; peak = Math.max(peak, active); await new Promise((r) => setTimeout(r, 5)); active--; return ok(); });
    const result = await runExtractionQueue(jobs, { fetch: send });
    expect(peak).toBe(2);
    expect(result.completed.map((c) => c.job.file.name)).toEqual(["primeiro.xml", "segundo.xml", "terceiro.xml"]);
  });
});
