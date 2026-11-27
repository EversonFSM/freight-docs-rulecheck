import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { firstPdfPage } from "@/lib/pdf-pages";

describe("CRT em vias", () => {
  it("envia apenas a primeira de 5 páginas", async () => {
    const d = await PDFDocument.create();
    for (let i = 0; i < 5; i++) d.addPage();
    const r = await firstPdfPage(await d.save());
    expect(r.pages).toBe(5);
    expect((await PDFDocument.load(r.bytes)).getPageCount()).toBe(1);
  });
  it("PDF ilegível segue inteiro", async () => {
    const raw = new Uint8Array([1, 2, 3]);
    expect((await firstPdfPage(raw)).bytes).toBe(raw);
  });
});
