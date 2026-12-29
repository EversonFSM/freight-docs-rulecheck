import { firstPdfPage } from "@/lib/pdf-pages";
import { isSpreadsheetName, spreadsheetToText } from "@/lib/spreadsheet";
import { createFileRoute } from "@tanstack/react-router";
import { createLovableAiGatewayRunIdFetch, getLovableAiGatewayRunId, getLovableAiGatewayResponseHeaders } from "@/lib/server/run-id";

// Prompts especializados por tipo: cada documento recebe só as regras que lhe dizem respeito.
const BASE = "Você é um auditor de comércio exterior rodoviário (Mercosul). Extraia fielmente os dados do documento. Números em formato decimal JSON (ponto como separador decimal; converta '1.234,56' para 1234.56). Pesos sempre em kg, cubagem em m³. NCM no formato 0000.00.00. Use null quando o dado não constar; nunca invente. 'referenced_documents' lista números de faturas, romaneios, NF-e, DU-E citados, cada um com seu rótulo (ex.: 'Invoice 123'). 'nfe_access_keys' lista chaves de acesso de 44 dígitos encontradas. 'carrier' é a transportadora. Em 'exporter', 'importer', 'carrier', 'consignee' e 'notify_party', copie a razão social completa como consta e, quando constar, acrescente o CNPJ/CUIT/RUT após o nome (ex.: 'Empresa X Ltda - CNPJ 00.000.000/0001-00'). Campos que não se aplicam a este tipo de documento ficam null ou vazios.";

const DG = " Produtos perigosos: extraia 'un_number' (Número da ONU, quatro dígitos em string, preservando zeros à esquerda) e 'risk_class' (Classe de Risco com divisão, ex.: '3' ou '6.1') por item, mantendo cada par associado à mercadoria correta. No nível do documento, preencha apenas com declaração geral inequívoca; com múltiplos pares, deixe os gerais null. Não deduza ONU ou classe pelo NCM, descrição ou conhecimento externo; ausência de declaração não significa carga não perigosa. Não confunda classe com grupo de embalagem, risco subsidiário ou NCM.";

const PACK = " Embalagens: 'packaging_description' é o texto literal que descreve quantidade e espécie dos volumes. 'packages' lista cada espécie com 'kind' (pallet, IBC, tambor, caixa, saco), 'quantity' e 'description'. Registre subunidades separadamente exatamente como no documento; não converta, generalize nem some espécies distintas.";

const PROMPTS: Record<string, string> = {
  invoice: BASE + DG + " Commercial Invoice: 'doc_number' é exclusivamente o número da fatura (Invoice No.), nunca Shipment No., remessa, ordem de embarque, SO/PO/DN/Delivery, pedido ou códigos de ERP. 'issue_date' é a data de emissão da Commercial Invoice (dd/mm/aaaa); 'total_value' é o total da Invoice, com 'currency' e 'incoterm'. 'freight_value' é o frete internacional destacado e 'insurance_value' o seguro internacional destacado (corpo, rodapé ou observações); null se não destacados. Em 'origin'/'destination', use cidade, província e país por extenso quando constarem.",
  packing: BASE + DG + PACK + " Packing List: 'doc_number' é o número do romaneio; 'packaging_description' é o resumo de embalagens; informe pesos bruto/líquido, volumes e cubagem totais e por item.",
  nf: BASE + DG + " NF-e brasileira: 'doc_number' é o número da nota e 'nfe_series' a série; 'total_value_brl' é o valor total em reais; informe transportadora, pesos, volumes e itens com NCM. Se o documento for uma Carta de Correção Eletrônica (CC-e, evento 110110), não trate como nota: preencha 'cce_correction' com o texto integral da correção exatamente como consta, 'doc_number'/'nfe_series' com o número e a série da NF-e corrigida, 'nfe_access_keys' com a chave dela, 'issue_date' com a data do evento, 'cce_sequence' com o número sequencial da correção e 'cce_protocol' com o protocolo; deixe itens vazios. Em NF-e comum, 'cce_correction', 'cce_sequence' e 'cce_protocol' ficam null.",
  due: BASE + " DU-E: 'doc_number' é o número da DU-E. 'issue_date' é a data de registro/emissão da DU-E (dd/mm/aaaa). 'nfe_refs' lista cada NF-e instrutiva com número e série (no padrão Siscomex 'Série/Número', ex.: '010/000381511' = série 10, número 381511). Extraia separadamente 'vmcv' (Valor da Mercadoria na Condição de Venda) e 'vmle' (Valor no Local de Embarque); 'total_value' é o VMCV, nunca o VMLE. Preserve a moeda em 'currency'; não converta. Use os totais declarados; se houver apenas valores por item, some cada coluna somente se todos tiverem valor legível e a mesma moeda. Não deduza VMLE a partir de VMCV ou de outros documentos.",
  permiso: BASE + DG + PACK + " Permiso de Embarque (exportação do país vizinho, importação no Brasil): 'doc_number' é o número do Permiso/Destinación; 'issue_date' a data de oficialização; 'customs_exit' a aduana de saída no exterior; informe moeda, valor FOB em 'total_value', Incoterm, pesos, volumes e itens com NCM/posição. Em 'referenced_documents' liste as faturas citadas.",
  mic: BASE + DG + PACK + " MIC/DTA (Manifesto Internacional de Carga): 'doc_number' é o número do MIC; 'carrier' o transportador; 'vehicle_plate' as placas do caminhão e semirreboque; 'customs_exit'/'customs_border' as aduanas de partida e destino/fronteira; 'referenced_documents' inclui o número do CRT (ex.: 'CRT BR123') e faturas. Campo 25 (Moeda): 'currency' é a moeda do valor FOB do Campo 27; preserve a grafia/código declarado, inclusive DOL (equivalente a USD). Campo 27 (Valor FOB): 'total_value' é exclusivamente o valor FOB das mercadorias, sem somar frete ou seguro. Campo 28 (Frete em US$): 'freight_value' é o valor do frete e 'freight_currency' é USD quando o valor estiver legível. Campo 29 (Seguro em US$): 'insurance_value' é o valor do seguro em USD. Os Campos 28/29 são denominados em USD pelo formulário; isso não torna a moeda do FOB automaticamente USD. Valores ausentes/ilegíveis ficam null, nunca zero presumido; zero explícito deve ser preservado. Não deduza valores de outros campos/documentos nem converta moedas. Informe também origem, destino, pesos, volumes e mercadorias.",
  crt: BASE + DG + PACK + " CRT: 'customs_exit'/'customs_border' vêm do Campo 18 com cidade e país do ponto de passagem (ex.: 'Uruguaiana/BR - Paso de los Libres/AR', 'Foz do Iguaçu/BR - Ciudad del Este/PY', 'Corumbá/BR - Puerto Quijarro/BO', 'Santana do Livramento/BR - Rivera/UY'; para Chile, o passo andino como Cristo Redentor/Los Libertadores ou Paso de Jama). 'freight_total' é o total do Campo 15; 'freight_external' é o Campo 19 (frete externo, da fronteira ao destino); 'freight_legs' lista cada trecho do Campo 22 com seu valor, preservando pontos inicial e final e siglas de país exatamente como no documento (ex.: 'Caxias do Sul/BR - Uruguaiana/BR', 'Uruguaiana/BR - San Lorenzo - Santa Fe - Argentina'); não some nem funda trechos, e o trecho internacional deve trazer o destino completo com cidade, província e país. 'freight_payment' é 'collect' se a pagar no destino ou 'prepaid' se pago na origem, conforme Campos 15/19; 'itinerary' resume o Campo 22, que é memória de cálculo do frete, não rota aduaneira. Em 'destination', o local de entrega por extenso (ex.: 'Rosario - Santa Fe - Argentina'). No Campo 17, não registre Shipment No., SO/PO/DN/Delivery nem códigos operacionais como fatura. Mercadorias e volumes vêm do Campo 11 ('packaging_description' é a parte do Campo 11 sobre volumes); procure ONU/classe no Campo 11 e observações. 'total_value'/'currency'/'incoterm' vêm do Campo 14; 'goods_value_declared' é o Campo 16 com 'goods_value_currency' e 'goods_value_incoterm'. Extraia 'freight_value' e 'insurance_value' só quando frete INTERNACIONAL e seguro estiverem explicitamente destacados; não use automaticamente o Campo 15. Demais campos: Campo 1 'exporter', Campo 4 'importer', Campo 5 'consignee', Campo 6 'notify_party', Campo 7 'issue_place' (somente local e país) e 'issue_date' (data do Campo 7), Campo 8 'pickup_place_date', Campo 9 'delivery_place_deadline', Campo 10 'successive_carriers', Campo 20 'cod_value' (número), Campos 21/23/24 'sender_signature'/'carrier_signature'/'consignee_signature' (nome ou 'Assinado' se só houver assinatura visível) e 'sender_signature_date'/'carrier_signature_date'/'consignee_signature_date' (somente a data de cada campo, em dd/mm/aaaa). Não copie a data de um campo para outro; data ausente ou ilegível fica null. Copie os textos como constam.",
};

const MAX_BYTES = 15 * 1024 * 1024;
const DOC_NAMES: Record<string, string> = {
  invoice: "Commercial Invoice (fatura comercial)",
  packing: "Packing List (romaneio de carga)",
  crt: "CRT — Conhecimento de Transporte Internacional por Rodovia, padrão ALADI (Campo 3 transportador, 11 volumes/mercadorias/NCM, 12 peso bruto/líquido, 13 m³, 14 valor/moeda/Incoterm, 15 frete/custos a pagar, 17 documentos anexos, 18 formalidades de alfândega, 19 frete externo, 22 declarações e observações com memória de cálculo do frete)",
  nf: "Nota Fiscal eletrônica (NF-e) brasileira de exportação",
  due: "DU-E — Declaração Única de Exportação",
  permiso: "Permiso de Embarque (declaração de exportação do país de origem)",
  mic: "MIC/DTA — Manifesto Internacional de Carga / Declaração de Trânsito Aduaneiro",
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
    cce_correction: S, cce_sequence: N, cce_protocol: S,
    nfe_refs: { type: "array", items: { type: "object", additionalProperties: false, properties: { number: S, series: S }, required: ["number", "series"] } },
    packaging_description: S,
    freight_value: N, insurance_value: N, goods_value_declared: N, goods_value_currency: S, goods_value_incoterm: S,
    consignee: S, notify_party: S, issue_place: S, pickup_place_date: S, delivery_place_deadline: S, successive_carriers: S, cod_value: N, sender_signature: S, sender_signature_date: S, carrier_signature: S, carrier_signature_date: S, consignee_signature: S, consignee_signature_date: S,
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
    "total_value", "total_value_brl", "vmcv", "vmle", "nfe_series", "cce_correction", "cce_sequence", "cce_protocol", "nfe_refs", "gross_weight_kg", "net_weight_kg", "volumes", "cbm", "origin",
    "destination", "customs_exit", "customs_border", "itinerary", "freight_currency", "freight_payment", "freight_total", "freight_external", "freight_legs", "referenced_documents", "nfe_access_keys", "packaging_description", "packages", "freight_value", "insurance_value", "goods_value_declared", "goods_value_currency", "goods_value_incoterm", "consignee", "notify_party", "issue_place", "pickup_place_date", "delivery_place_deadline", "successive_carriers", "cod_value", "sender_signature", "sender_signature_date", "carrier_signature", "carrier_signature_date", "consignee_signature", "consignee_signature_date", "items",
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
          if (docType === "crt") bytes = (await firstPdfPage(bytes)).bytes;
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
            messages: [{ role: "system", content: PROMPTS[docType] }, { role: "user", content }],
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
