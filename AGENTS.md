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
- Invoice/Packing List spreadsheets (.xlsx/.xls/.csv) are converted in memory to compact tab-separated text (hidden/empty sheets, blank rows and empty columns dropped) by src/lib/spreadsheet.ts and sent to the same extraction schema; other document types reject spreadsheets.
- Document extraction uses only the Lovable AI Gateway (streamed chat completions with a strict json_schema, LOVABLE_API_KEY server-only); there is no direct provider path or provider key. Preserve the existing extraction contract.
- Both demo and live results use ReportHeader and the audit-report print classes; keep PDF export in the native browser print flow so commercial results never need uploading to a PDF service.
- Extraction retries belong only to the browser queue (2 documents at a time; a block stops new starts and keeps unfinished jobs pending): retry explicit transient 429/5xx responses with bounded backoff, honor Retry-After, pause the batch on credit/access blocks, and resume only pending files after user action; never automatically replay ambiguous connection/stream failures or store files outside tab memory.
- Dangerous-goods reconciliation lives in a browser-safe pure module and compares explicit UN-number/risk-class pairs per item across documents; missing declarations remain unverified, so neither NCM nor absence can imply a non-dangerous load.
- The side-by-side source viewer (SourceViewer, "Documento original x auditoria") was removed by user request; audit results render directly with no original-document panel. Do not reintroduce it or pdfjs-dist unless the user asks.
- Package-species reconciliation (Packing List x CRT Campo 11) lives in the browser-safe pure module src/lib/packaging.ts; specific species (IBCs, drums, boxes) omitted or generalized in the CRT are divergences even when total volumes match.
- Border recognition (Brazil x AR/UY/PY/BO, Chile via Andean passes) and CRT freight reconciliation (Campos 15/18/19/22) live in the browser-safe pure module src/lib/borders.ts; Campo 19 is conforming when it equals any Campo 22 leg, national or international.
- NF-e x DU-E linking lives in the browser-safe pure module src/lib/nfe-link.ts and matches only NF-e number and series; 44-digit access keys are never required or compared.
- NF-e quantity and duplicate reconciliation live in src/lib/nfe-link.ts; preserve submitted category counts across queue resume, deduplicate DU-E references, and use the first explicit number/series occurrence for NF-e counts, links, items and values while retaining all originals for hazard evidence and duplicate alerts; never deduplicate missing identities or CC-e as NF-e.
- CRT goods values and DU-E VMCV/VMLE/deduction reconciliation live in the browser-safe pure module src/lib/goods-value.ts; check each reference's currency independently and leave required missing or incompatible evidence unverified. VMCV/VMLE omit absent optional CRT references, so matching Invoice values do not raise false alerts.
- Campo 17 reference check (src/lib/invoice-refs.ts) matches only Commercial Invoice numbers exactly; Shipment No./SO/PO/DN/Delivery/ERP codes never count as invoice references.
- Light and dark themes are driven only by design tokens: the .dark block in src/styles.css, the pre-paint bootstrap script rendered in src/routes/__root.tsx, and the helpers in src/lib/theme.ts; new colors must be tokens so both themes follow, and the printed laudo always renders on white paper whatever the screen theme is.
- CC-e (NF-e event 110110) is recognized and read locally in the browser by the pure module src/lib/cce.ts before any AI call; CC-e files are shown separately and never audited as NF-e.
- CC-e: PDF via cce_* fields; applyCce corrects NF-e for checks, trace keeps originals.
- Commercial description check (CRT Campo 11 x Invoice/NF-e per NCM) lives in the browser-safe pure module src/lib/item-descriptions.ts; accents/case/spacing never count as divergence.
- The CRT draft (src/lib/crt-draft.ts) is built only from Invoice/Packing List/NF-e data and never invents freight values; CRT and DU-E uploads are optional, and the live report shows a unified matrix and exceptions first with details collapsed.
- Extraction prompts in src/routes/api/extract.ts are specialized per document type (PROMPTS map) over one shared json_schema, so each document only carries its own rules.
- CRT PDFs are trimmed in memory to page 1 (src/lib/pdf-pages.ts, pdf-lib) before extraction: the 5 vias are identical copies, so only one is read.
- normalizeCurrency (goods-value.ts): DOL/US$/U$S/USD → USD, R$ → BRL; NF-e BRL is fiscal, not commercial.
- CopyValue is shared by draft and rectification cards; it copies only the displayed field value, excluding headings and justifications, so pasted text stays consistent.
- DU-E 15-day validity: pure module src/lib/due-validity.ts.
- CRT copy values: src/lib/crt-suggestions.ts.

- import-checks.ts: CIP CRT14 = MIC27+28+29 (USD, all values); calculation shown; MIC FOB stays separate.
- Routes: / hub, /exportacao + /importacao (Workspace), /crt-mic.
- Party matching (Campos 1/3/4/5/6, Permiso exporter, MIC carrier): src/lib/party-names.ts; CNPJ/CUIT decides when both sides have one, else normalized names ignore legal forms/abbreviations; suggestions use the fullest name.
