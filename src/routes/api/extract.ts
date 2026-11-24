import { isSpreadsheetName, spreadsheetToText } from "@/lib/spreadsheet";
import { createFileRoute } from "@tanstack/react-router";
import { createLovableAiGatewayRunIdFetch, getLovableAiGatewayRunId, getLovableAiGatewayResponseHeaders } from "@/lib/server/run-id";

const SYSTEM_PROMPT =
  "Você é um auditor de comércio exterior rodoviário (Mercosul). Extraia fielmente os dados do documento. Números em formato decimal JSON (ponto como separador decimal; converta '1.234,56' para 1234.56). Pesos sempre em kg, cubagem em m³. NCM no formato 0000.00.00. Use null quando o dado não constar; nunca invente. 'referenced_documents' lista números de faturas, romaneios, NF-e, DU-E citados, cada um com seu rótulo (ex.: 'Invoice 123'). Na Commercial Invoice, 'doc_number' é exclusivamente o número da fatura (Invoice No.), nunca Shipment No., remessa, ordem de embarque, SO/PO/DN/Delivery, pedido ou outros códigos de ERP. No Campo 17 do CRT, não registre Shipment No., SO/PO/DN/Delivery nem códigos operacionais como fatura. 'nfe_access_keys' lista chaves de acesso de 44 dígitos encontradas. Em NF-e, 'total_value_brl' é o valor total em reais. 'carrier' é a transportadora. Para CRT: 'customs_exit'/'customs_border' vêm do Campo 18 (aduana de saída/fronteira); 'freight_total' é o total do Campo 15 (frete/custos a pagar); 'freight_external' é o Campo 19 (frete externo, da fronteira ao destino); 'freight_legs' lista cada trecho de frete do Campo 22 (ex.: trecho nacional até a fronteira, trecho internacional) com seu valor; 'freight_payment' é 'collect' se o frete é a pagar no destino (Freight Collect / por conta do destinatário) ou 'prepaid' se pago na origem (Freight Prepaid / remetente), conforme Campos 15/19; 'itinerary' resume o texto do Campo 22. O Campo 22 é memória de cálculo do frete, não rota aduaneira. Fora do CRT, deixe os campos de frete null/vazios.";

const DANGEROUS_GOODS_PROMPT = " Para produtos perigosos, extraia 'un_number' (Número da ONU, quatro dígitos em string, preservando zeros à esquerda) e 'risk_class' (Classe de Risco, incluindo divisão, ex.: '3' ou '6.1') por item, mantendo cada par associado à mercadoria correta. No nível do documento, preencha esses campos apenas quando houver uma declaração geral inequívoca; se houver múltiplos pares, deixe os campos gerais null e registre cada par nos itens. No CRT, procure a declaração de mercadorias no Campo 11 e eventuais observações. Não deduza ONU ou classe pelo NCM, descrição ou conhecimento externo; ausência de declaração não significa carga não perigosa. Use null se ausente. Não confunda classe com grupo de embalagem, risco subsidiário ou código NCM.";

const BORDER_PROMPT = " Fronteiras: no Campo 18, registre em 'customs_exit'/'customs_border' a cidade e o país do ponto de passagem (ex.: 'Uruguaiana/BR - Paso de los Libres/AR', 'Foz do Iguaçu/BR - Ciudad del Este/PY', 'Corumbá/BR - Puerto Quijarro/BO', 'Santana do Livramento/BR - Rivera/UY'; para Chile, o passo andino como Cristo Redentor/Los Libertadores ou Paso de Jama). Em 'freight_legs', a 'description' de cada trecho deve preservar os pontos inicial e final e siglas de país exatamente como no Campo 22 (ex.: 'Caxias do Sul/BR - Uruguaiana/BR', 'Uruguaiana/BR - Buenos Aires/AR'); não some nem funda trechos. O trecho internacional deve trazer o destino completo, com cidade, província e país (ex.: 'Uruguaiana/BR - San Lorenzo - Santa Fe - Argentina', 'Paso de los Libres/AR - Rosario - Santa Fe - Argentina'); nunca corte o destino final nem omita a província. Em 'destination', registre o local de destino/entrega do CRT por extenso, com cidade, província e país (ex.: 'Rosario - Santa Fe - Argentina', 'San Lorenzo - Santa Fe - Argentina').";

const PACKAGING_PROMPT = BORDER_PROMPT + " Embalagens: 'packaging_description' é o texto literal que descreve a quantidade e a espécie dos volumes (no CRT, a parte do Campo 11 sobre volumes/embalagens, ex.: '24 pallets de madeira'; no Packing List, o resumo de embalagens). 'packages' lista cada espécie declarada com 'kind' (ex.: pallet, IBC, tambor, caixa, saco), 'quantity' e 'description' (ex.: { kind: 'IBC', quantity: 6 }). Registre subunidades separadamente (pallets, IBCs/contêineres, tambores, caixas) exatamente como no documento; não converta nem generalize espécies e não some espécies distintas numa só.";

const VALUE_PROMPT = " Valores: na Commercial Invoice, 'freight_value' é o frete internacional destacado e 'insurance_value' o seguro internacional destacado (corpo, rodapé ou observações, ex.: INTERNATIONAL FREIGHT, FREIGHT, INSURANCE, SEGURO); null se não destacados. 'total_value' continua sendo o total da Invoice. No CRT, 'total_value'/'currency'/'incoterm' vêm do Campo 14; 'goods_value_declared' é o valor do Campo 16 (Declaração do Valor das Mercadorias), com 'goods_value_currency' e 'goods_value_incoterm' (ex.: FCA) ali indicados. No CRT também extraia 'freight_value' e 'insurance_value' quando frete INTERNACIONAL e seguro estiverem explicitamente destacados nos campos ou observações; não use automaticamente o frete total do Campo 15, que pode incluir trecho nacional. Na DU-E, extraia separadamente 'vmcv' (Valor da Mercadoria na Condição de Venda) e 'vmle' (Valor da Mercadoria no Local de Embarque), como números decimais JSON. Preserve a moeda declarada em 'currency'; não converta valores. Use os totais declarados; se houver apenas valores por item, some cada coluna separadamente somente se todos os itens tiverem valor legível e a mesma moeda. 'total_value' da DU-E é o VMCV, nunca o VMLE. Não deduza VMLE a partir de VMCV ou de outros documentos: use null quando ausente. Fora da DU-E, vmcv/vmle são null; fora da Invoice/CRT, os campos específicos de frete, seguro e Campo 16 são null. Estas instruções específicas prevalecem sobre a orientação geral de deixar campos de frete vazios fora do CRT.";

const CRT_FIELDS_PROMPT = " CRT, demais campos (null fora do CRT ou se ausentes): Campo 1 'exporter' (remetente), Campo 4 'importer' (destinatário), Campo 5 'consignee' (consignatário), Campo 6 'notify_party' (notificar a), Campo 7 'issue_place' (local e país de emissão), Campo 8 'pickup_place_date' (local, país e data em que o transportador assume a carga), Campo 9 'delivery_place_deadline' (local, país e prazo de entrega), Campo 10 'successive_carriers' (transportadores sucessivos), Campo 20 'cod_value' (valor do reembolso contra entrega, número), Campos 21/23/24 'sender_signature'/'carrier_signature'/'consignee_signature' (nome e data da assinatura/carimbo, ou 'Assinado' se só houver assinatura visível). Copie o texto como consta.";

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
    incoterm: S, currency: S, total_value: N, total_value_brl: N, vmcv: N, vmle: N,
    gross_weight_kg: N, net_weight_kg: N, volumes: N, cbm: N,
    origin: S, destination: S, customs_exit: S, customs_border: S, itinerary: S,
    freight_currency: S, freight_payment: { type: ["string", "null"], enum: ["collect", "prepaid", null] }, freight_total: N, freight_external: N,
    freight_legs: { type: "array", items: { type: "object", additionalProperties: false, properties: { description: S, value: N }, required: ["description", "value"] } },
    referenced_documents: { type: "array", items: { type: "string" } },
    nfe_access_keys: { type: "array", items: { type: "string" } },
    nfe_series: S,
    nfe_refs: { type: "array", items: { type: "object", additionalProperties: false, properties: { number: S, series: S }, required: ["number", "series"] } },
    packaging_description: S,
    freight_value: N, insurance_value: N, goods_value_declared: N, goods_value_currency: S, goods_value_incoterm: S,
    consignee: S, notify_party: S, issue_place: S, pickup_place_date: S, delivery_place_deadline: S, successive_carriers: S, cod_value: N, sender_signature: S, carrier_signature: S, consignee_signature: S,
    packages: { type: "array", items: { type: "object", additionalProperties: false, properties: { kind: S, quantity: N, description: S }, required: ["kind", "quantity", "description"] } },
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
    "total_value", "total_value_brl", "vmcv", "vmle", "nfe_series", "nfe_refs", "gross_weight_kg", "net_weight_kg", "volumes", "cbm", "origin",
    "destination", "customs_exit", "customs_border", "itinerary", "freight_currency", "freight_payment", "freight_total", "freight_external", "freight_legs", "referenced_documents", "nfe_access_keys", "packaging_description", "packages", "freight_value", "insurance_value", "goods_value_declared", "goods_value_currency", "goods_value_incoterm", "consignee", "notify_party", "issue_place", "pickup_place_date", "delivery_place_deadline", "successive_carriers", "cod_value", "sender_signature", "carrier_signature", "consignee_signature", "items",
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
        const apiKey = process.env["LOVABLE_API_KEY"];
        if (!apiKey) return json({ error: "Serviço de IA não configurado." }, 500);

        let form: FormData | null = await request.formData().catch(() => null);
        const file = form?.get("file");
        const docType = String(form?.get("docType") ?? "");
        form = null;
        if (!(file instanceof File) || !DOC_NAMES[docType]) return json({ error: "Arquivo ou tipo de documento inválido." }, 400);
        if (file.size === 0) return json({ error: "Arquivo vazio." }, 400);
        if (file.size > MAX_BYTES) return json({ error: "Arquivo acima de 15 MB." }, 400);

        const isXml = /\.xml$/i.test(file.name) || file.type.includes("xml");
        const isPdf = /\.pdf$/i.test(file.name) || file.type === "application/pdf";
        const isSheet = isSpreadsheetName(file.name);
        if (isSheet && docType !== "invoice" && docType !== "packing") return json({ error: "Planilhas são aceitas apenas para Commercial Invoice e Packing List." }, 400);
        if (!isXml && !isPdf && !isSheet) return json({ error: "Formato não suportado (use PDF, XML, Excel ou CSV)." }, 400);

        // Conteúdo existe apenas nesta requisição, em memória; nada é gravado.
        let bytes: Uint8Array | null = new Uint8Array(await file.arrayBuffer());

        const content: unknown[] = [];
        if (isSheet) {
          let text: string;
          try { text = spreadsheetToText(bytes, file.name); } catch { return json({ error: "Não foi possível ler a planilha." }, 400); }
          content.push({ type: "text", text: `Conteúdo tabular da planilha (abas separadas por "### Aba", colunas por TAB):\n${text}` });
        } else if (isXml) {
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
            messages: [{ role: "system", content: SYSTEM_PROMPT + DANGEROUS_GOODS_PROMPT + PACKAGING_PROMPT + VALUE_PROMPT + CRT_FIELDS_PROMPT }, { role: "user", content }],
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
