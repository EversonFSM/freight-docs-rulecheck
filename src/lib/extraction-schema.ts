export type DocKey = "invoice" | "packing" | "crt" | "nf" | "due" | "permiso" | "mic";

export type ExtractedItem = {
  un_number?: string | null;
  risk_class?: string | null;
  ncm: string | null;
  description: string | null;
  quantity: number | null;
  unit: string | null;
  gross_weight_kg: number | null;
  net_weight_kg: number | null;
  value: number | null;
};

export type ExtractedDoc = {
  un_number?: string | null;
  risk_class?: string | null;
  doc_number: string | null;
  issue_date: string | null;
  exporter: string | null;
  importer: string | null;
  carrier: string | null;
  vehicle_plate: string | null;
  incoterm: string | null;
  currency: string | null;
  total_value: number | null;
  total_value_brl: number | null;
  vmcv?: number | null;
  vmle?: number | null;
  gross_weight_kg: number | null;
  net_weight_kg: number | null;
  volumes: number | null;
  cbm: number | null;
  origin: string | null;
  destination: string | null;
  customs_exit: string | null;
  customs_border: string | null;
  itinerary: string | null;
  freight_currency: string | null;
  freight_payment: "collect" | "prepaid" | null;
  freight_total: number | null;
  freight_external: number | null;
  freight_legs: { description: string | null; value: number | null }[];
  referenced_documents: string[];
  nfe_access_keys: string[];
  nfe_series?: string | null;
  /** NF slot: set only when the PDF is a CC-e (event 110110). */
  cce_correction?: string | null;
  cce_sequence?: number | null;
  cce_protocol?: string | null;
  nfe_refs?: { number: string | null; series: string | null }[];
  packaging_description?: string | null;
  packages?: { kind: string | null; quantity: number | null; description: string | null }[];
  /** MIC: Campo 28, explicitly denominated in USD; freight_currency holds USD. */
  freight_value?: number | null;
  /** MIC: Campo 29, explicitly denominated in USD, independent of FOB currency. */
  insurance_value?: number | null;
  goods_value_declared?: number | null;
  goods_value_currency?: string | null;
  goods_value_incoterm?: string | null;
  consignee?: string | null;
  notify_party?: string | null;
  issue_place?: string | null;
  pickup_place_date?: string | null;
  delivery_place_deadline?: string | null;
  successive_carriers?: string | null;
  cod_value?: number | null;
  sender_signature?: string | null;
  /** CRT Campo 21: data da assinatura, separada do nome/texto. */
  sender_signature_date?: string | null;
  carrier_signature?: string | null;
  /** CRT Campo 23: data da assinatura, separada do nome/texto. */
  carrier_signature_date?: string | null;
  consignee_signature?: string | null;
  /** CRT Campo 24: data da assinatura, separada do nome/texto. */
  consignee_signature_date?: string | null;
  items: ExtractedItem[];
};

export type FileExtraction = {
  docType: DocKey;
  fileName: string;
  data: ExtractedDoc;
  /** Present when the NF file is a CC-e event (read locally); `data` is then empty and not audited as an NF-e. */
  cce?: import("./cce").CceEvent;
};
