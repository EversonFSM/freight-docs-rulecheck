<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->
- Document extraction runs in the /api/extract server route: files are processed in memory per request and never stored, to keep commercial data private.
- Document extraction uses only the Lovable AI Gateway (streamed chat completions with a strict json_schema, LOVABLE_API_KEY server-only); there is no direct provider path or provider key. Preserve the existing extraction contract.
- Both demo and live results use ReportHeader and the audit-report print classes; keep PDF export in the native browser print flow so commercial results never need uploading to a PDF service.
- Extraction retries belong only to the sequential browser queue: retry explicit transient 429/5xx responses with bounded backoff, honor Retry-After, pause the batch on credit/access blocks, and resume only pending files after user action; never automatically replay ambiguous connection/stream failures or store files outside tab memory.
- Dangerous-goods reconciliation lives in a browser-safe pure module and compares explicit UN-number/risk-class pairs per item across documents; missing declarations remain unverified, so neither NCM nor absence can imply a non-dangerous load.
- The side-by-side source viewer renders original PDFs in the browser with pdfjs-dist pinned to 4.x (5.x needs Map.getOrInsertComputed, missing in many browsers); originals stay only in tab memory and highlights come from the pure matcher in src/lib/source-highlights.ts.
- Package-species reconciliation (Packing List x CRT Campo 11) lives in the browser-safe pure module src/lib/packaging.ts; specific species (IBCs, drums, boxes) omitted or generalized in the CRT are divergences even when total volumes match.
