import { createFileRoute } from "@tanstack/react-router";
import { createLovableAiGatewayRunIdFetch, getLovableAiGatewayRunId, getLovableAiGatewayResponseHeaders } from "@/lib/server/run-id";
import { toGeminiSchema } from "@/lib/gemini-schema";

const SYSTEM_PROMPT =
  "Você é um auditor de comércio exterior rodoviário (Mercosul). Extraia fielmente os dados do documento. Números em formato decimal JSON (ponto como separador decimal; converta '1.234,56' para 1234.56). Pesos sempre em kg, cubagem em m³. NCM no formato 0000.00.00. Use null quando o dado não constar; nunca invente. 'referenced_documents' lista números de faturas, romaneios, NF-e, DU-E citados. 'nfe_access_keys' lista chaves de acesso de 44 dígitos encontradas. Em NF-e, 'total_value_brl' é o valor total em reais. 'carrier' é a transportadora. Para CRT: 'customs_exit'/'customs_border' vêm do Campo 18 (aduana de saída/fronteira); 'freight_total' é o total do Campo 15 (frete/custos a pagar); 'freight_external' é o Campo 19 (frete externo, da fronteira ao destino); 'freight_legs' lista cada trecho de frete do Campo 22 (ex.: trecho nacional até a fronteira, trecho internacional) com seu valor; 'freight_payment' é 'collect' se o frete é a pagar no destino (Freight Collect / por conta do destinatário) ou 'prepaid' se pago na origem (Freight Prepaid / remetente), conforme Campos 15/19; 'itinerary' resume o texto do Campo 22. O Campo 22 é memória de cálculo do frete, não rota aduaneira. Fora do CRT, deixe os campos de frete null/vazios.";

const DANGEROUS_GOODS_PROMPT = " Para produtos perigosos, extraia 'un_number' (Número da ONU, quatro dígitos em string, preservando zeros à esquerda) e 'risk_class' (Classe de Risco, incluindo divisão, ex.: '3' ou '6.1') por item, mantendo cada par associado à mercadoria correta. No nível do documento, preencha esses campos apenas quando houver uma declaração geral inequívoca; se houver múltiplos pares, deixe os campos gerais null e registre cada par nos itens. No CRT, procure a declaração de mercadorias no Campo 11 e eventuais observações. Não deduza ONU ou classe pelo NCM, descrição ou conhecimento externo; ausência de declaração não significa carga não perigosa. Use null se ausente. Não confunda classe com grupo de embalagem, risco subsidiário ou código NCM.";

const GEMINI_MODEL = "gemini-3.8-flash";

const MAX_BYTES = 15 * 1024 * 1024;
const DOC_NAMES: Record<string, string> = {
  invoice: "Commercial Invoice (fatura comercial)",
  packing: "Packing List (romaneio de carga)",
  crt: "CRT — Conhecimento de Transporte Internacional por Rodovia, padrão ALADI (Campo 3 transportador, 11 volumes/mercadorias/NCM, 12 peso bruto/líquido, 13 m³, 14 valor/moeda/Incoterm, 15 frete/custos a pagar, 17 documentos anexos, 18 formalidades de alfândega, 19 frete externo, 22 declarações e observações com memória de cálculo do frete)",
  nf: "Nota Fiscal eletrônica (NF-e) brasileira de exportação",
  due: "DU-E — Declaração Única de Exportação",
};

const S = { type: ["string", "null"] };
const N = { type: ["number", "null"] };
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    un_number: S, risk_class: S,
    doc_number: S, issue_date: S, exporter: S, importer: S, carrier: S, vehicle_plate: S,
    incoterm: S, currency: S, total_value: N, total_value_brl: N,
    gross_weight_kg: N, net_weight_kg: N, volumes: N, cbm: N,
    origin: S, destination: S, customs_exit: S, customs_border: S, itinerary: S,
    freight_currency: S, freight_payment: { type: ["string", "null"], enum: ["collect", "prepaid", null] }, freight_total: N, freight_external: N,
    freight_legs: { type: "array", items: { type: "object", additionalProperties: false, properties: { description: S, value: N }, required: ["description", "value"] } },
    referenced_documents: { type: "array", items: { type: "string" } },
    nfe_access_keys: { type: "array", items: { type: "string" } },
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: { un_number: S, risk_class: S, ncm: S, description: S, quantity: N, unit: S, gross_weight_kg: N, net_weight_kg: N, value: N },
        required: ["un_number", "risk_class", "ncm", "description", "quantity", "unit", "gross_weight_kg", "net_weight_kg", "value"],
      },
    },
  },
  required: [
    "un_number", "risk_class",
    "doc_number", "issue_date", "exporter", "importer", "carrier", "vehicle_plate", "incoterm", "currency",
    "total_value", "total_value_brl", "gross_weight_kg", "net_weight_kg", "volumes", "cbm", "origin",
    "destination", "customs_exit", "customs_border", "itinerary", "freight_currency", "freight_payment", "freight_total", "freight_external", "freight_legs", "referenced_documents", "nfe_access_keys", "items",
  ],
};

function toBase64(bytes: Uint8Array) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

const json = (body: unknown, status = 200, headers?: HeadersInit) =>
  new Response(JSON.stringify(body), { status, headers: new Headers({ ...Object.fromEntries(new Headers(headers)), "content-type": "application/json", "cache-control": "no-store" }) });

export const Route = createFileRoute("/api/extract")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const geminiKey = process.env["GEMINI_API_KEY"];
        const apiKey = process.env["LOVABLE_API_KEY"];
        if (!geminiKey && !apiKey) return json({ error: "Serviço de IA não configurado." }, 500);

        let form: FormData | null = await request.formData().catch(() => null);
        const file = form?.get("file");
        const docType = String(form?.get("docType") ?? "");
        form = null;
        if (!(file instanceof File) || !DOC_NAMES[docType]) return json({ error: "Arquivo ou tipo de documento inválido." }, 400);
        if (file.size === 0) return json({ error: "Arquivo vazio." }, 400);
        if (file.size > MAX_BYTES) return json({ error: "Arquivo acima de 15 MB." }, 400);

        const isXml = /\.xml$/i.test(file.name) || file.type.includes("xml");
        const isPdf = /\.pdf$/i.test(file.name) || file.type === "application/pdf";
        if (!isXml && !isPdf) return json({ error: "Formato não suportado (use PDF ou XML)." }, 400);

        // Conteúdo existe apenas nesta requisição, em memória; nada é gravado.
        let bytes: Uint8Array | null = new Uint8Array(await file.arrayBuffer());

        if (geminiKey) {
          // Caminho direto com a API do Google Gemini; a chave vive apenas no servidor.
          const parts: unknown[] = [];
          if (isXml) {
            parts.push({ text: `Conteúdo XML do documento:\n${new TextDecoder().decode(bytes).slice(0, 300_000)}` });
          } else {
            parts.push({ inlineData: { mimeType: "application/pdf", data: toBase64(bytes) } });
          }
          bytes = null;
          parts.push({ text: `Extraia os dados estruturados deste documento: ${DOC_NAMES[docType]}.` });

          const upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
            method: "POST",
            signal: request.signal,
            headers: { "content-type": "application/json", "x-goog-api-key": geminiKey },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: SYSTEM_PROMPT + DANGEROUS_GOODS_PROMPT }] },
              contents: [{ role: "user", parts }],
              generationConfig: { responseMimeType: "application/json", responseSchema: toGeminiSchema(SCHEMA) },
            }),
          }).catch(() => null);
          parts.length = 0;
          if (!upstream) return json({ error: request.signal.aborted ? "Processamento interrompido." : "Conexão interrompida; o processamento pode ter ocorrido. Confirme antes de retomar.", retryable: false }, request.signal.aborted ? 499 : 502);

          if (!upstream.ok) {
            const msg = await upstream.text().catch(() => "");
            console.error("Gemini API error", upstream.status);
            let detailMessage = "";
            let retryAfterSeconds: string | null = upstream.headers.get("Retry-After");
            try {
              const err = (JSON.parse(msg) as { error?: { message?: unknown; details?: { retryDelay?: unknown }[] } }).error;
              detailMessage = typeof err?.message === "string" ? err.message : "";
              for (const detail of err?.details ?? []) {
                const retryDelay = typeof detail?.retryDelay === "string" ? detail.retryDelay : "";
                const seconds = Number.parseFloat(retryDelay);
                if (!retryAfterSeconds && retryDelay.endsWith("s") && Number.isFinite(seconds)) retryAfterSeconds = String(Math.ceil(seconds));
              }
            } catch { /* do not expose raw provider bodies */ }
            const keyProblem = upstream.status === 401 || upstream.status === 403 || (upstream.status === 400 && /api[_ ]key|API_KEY_INVALID/i.test(detailMessage));
            if (keyProblem) {
              return json({ error: "Chave da API do Gemini inválida, revogada ou sem permissão. Cadastre uma nova chave nos segredos do projeto e retome os arquivos pendentes.", retryable: false, requiresOwnerAction: true }, 401);
            }
            if (upstream.status === 429) {
              const headers = new Headers();
              if (retryAfterSeconds) headers.set("Retry-After", retryAfterSeconds);
              return json({ error: "Limite de uso da API do Gemini atingido; tente novamente em instantes.", retryable: true }, 429, headers);
            }
            if (upstream.status >= 500) return json({ error: "Serviço do Gemini temporariamente indisponível; tente novamente em instantes.", retryable: true }, 502);
            return json({ error: "Falha ao processar o documento com o Gemini.", retryable: false }, 502);
          }

          const payload = (await upstream.json().catch(() => null)) as {
            promptFeedback?: { blockReason?: string };
            candidates?: { finishReason?: string; content?: { parts?: { text?: unknown }[] } }[];
          } | null;
          let out = "";
          let blocked = Boolean(payload?.promptFeedback?.blockReason);
          for (const candidate of payload?.candidates ?? []) {
            for (const part of candidate.content?.parts ?? []) if (typeof part.text === "string") out += part.text;
            if (candidate.finishReason && !["STOP", "MAX_TOKENS"].includes(candidate.finishReason)) blocked = true;
          }
          if (blocked) return json({ error: "A IA não conseguiu processar este documento.", retryable: false }, 422);
          if (!out) return json({ error: "Resposta da IA inválida para este documento.", retryable: false }, 502);
          try {
            return json({ docType, fileName: file.name, data: JSON.parse(out) });
          } catch {
            return json({ error: "Resposta da IA inválida para este documento.", retryable: false }, 502);
          }
        }

        if (!apiKey) return json({ error: "Serviço de IA não configurado." }, 500);
        const content: unknown[] = [];
        if (isXml) {
          content.push({ type: "text", text: `Conteúdo XML do documento:\n${new TextDecoder().decode(bytes).slice(0, 300_000)}` });
        } else {
          content.push({ type: "file", file: { filename: file.name, file_data: `data:application/pdf;base64,${toBase64(bytes)}` } });
        }
        bytes = null;
        content.push({ type: "text", text: `Extraia os dados estruturados deste documento: ${DOC_NAMES[docType]}.` });

        const gateway = createLovableAiGatewayRunIdFetch(getLovableAiGatewayRunId(request));
        const upstream = await gateway.fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
          method: "POST",
          signal: request.signal,
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${apiKey}`,
            "Lovable-API-Key": apiKey,
            "X-Lovable-AIG-SDK": "fetch",
          },
          body: JSON.stringify({
            model: "google/gemini-3.8-flash",
            stream: true,
            store: false,
            messages: [{ role: "system", content: SYSTEM_PROMPT + DANGEROUS_GOODS_PROMPT }, { role: "user", content }],
            response_format: { type: "json_schema", json_schema: { name: "documento_comex", strict: true, schema: SCHEMA } },
          }),
        }).catch(() => null);
        content.length = 0;
        if (!upstream) return json({ error: request.signal.aborted ? "Processamento interrompido." : "Conexão interrompida; o processamento pode ter ocorrido. Confirme antes de retomar.", retryable: false }, request.signal.aborted ? 499 : 502);
        const responseHeaders = getLovableAiGatewayResponseHeaders(upstream.headers);

        if (!upstream.ok || !upstream.body) {
          const msg = await upstream.text().catch(() => "");
          console.error("AI gateway error", upstream.status);
          let detail: { message?: string; type?: string; props?: { retryable?: boolean; requires?: string } } = {};
          try {
            const parsed = JSON.parse(msg);
            detail = typeof parsed.error === "object" && parsed.error ? parsed.error : parsed;
          } catch { /* do not expose raw provider bodies */ }
          const friendly =
            upstream.status === 402 ? "Créditos de IA esgotados no workspace." :
            upstream.status === 429 ? "Muitas requisições; tente novamente em instantes." :
            upstream.status === 403 ? "Acesso à IA bloqueado para este workspace." :
            "Falha ao processar o documento com IA.";
          const retryable = (upstream.status === 429 || upstream.status >= 500) && detail.props?.retryable !== false && !/account|configuration|permission/i.test(detail.type ?? "");
          const requiresOwnerAction = upstream.status === 402 || (upstream.status === 403 && (detail.type === "credit_limit_reached" || detail.type === "ai_disabled"));
          const retryAfter = upstream.headers.get("Retry-After");
          if (retryAfter) responseHeaders.set("Retry-After", retryAfter);
          return json({ error: typeof detail.message === "string" ? detail.message : friendly, retryable, requiresOwnerAction }, upstream.status >= 400 ? upstream.status : 502, responseHeaders);
        }

        const reader = upstream.body.getReader();
        const dec = new TextDecoder();
        let buf = "", out = "", failure: string | null = null;
        try { while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let idx;
          while ((idx = buf.indexOf("\n\n")) >= 0) {
            const frame = buf.slice(0, idx);
            buf = buf.slice(idx + 2);
            for (const line of frame.split("\n")) {
              if (!line.startsWith("data:")) continue;
              const payload = line.slice(5).trim();
              if (!payload || payload === "[DONE]") continue;
              try {
                const ev = JSON.parse(payload);
                 for (const choice of ev.choices ?? []) {
                   if (typeof choice.delta?.content === "string") out += choice.delta.content;
                   if (choice.delta?.refusal || choice.finish_reason === "content_filter") failure = "A IA não conseguiu processar este documento.";
                 }
                 if (ev.error) failure = "A IA não conseguiu processar este documento.";
              } catch { /* frame parcial */ }
            }
          }
        } } catch {
          return json({ error: request.signal.aborted ? "Processamento interrompido." : "Resposta da IA interrompida; confirme antes de retomar.", retryable: false }, request.signal.aborted ? 499 : 502, responseHeaders);
        } finally { reader.releaseLock(); }
        if (failure) return json({ error: failure, retryable: false }, 422, responseHeaders);
        try {
          return json({ docType, fileName: file.name, data: JSON.parse(out) }, 200, responseHeaders);
        } catch {
          return json({ error: "Resposta da IA inválida para este documento.", retryable: false }, 502, responseHeaders);
        }
      },
    },
  },
});
