import { PDFDocument } from "pdf-lib";

// CRT emitido em vias idênticas: mantém só a primeira página, em memória. Falha de leitura devolve o PDF original.
export async function firstPdfPage(bytes: Uint8Array): Promise<{ bytes: Uint8Array; pages: number }> {
  try {
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const pages = src.getPageCount();
    if (pages <= 1) return { bytes, pages };
    const out = await PDFDocument.create();
    const [page] = await out.copyPages(src, [0]);
    out.addPage(page!);
    return { bytes: await out.save(), pages };
  } catch {
    return { bytes, pages: 0 };
  }
}
