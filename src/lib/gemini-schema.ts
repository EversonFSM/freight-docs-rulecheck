// Converts the extraction JSON Schema (OpenAI-style, with ["string","null"] unions)
// into the subset accepted by the Gemini API's generationConfig.responseSchema.
type JsonObject = Record<string, unknown>;

export function toGeminiSchema(node: JsonObject): JsonObject {
  const typeArr = Array.isArray(node["type"]) ? (node["type"] as string[]) : null;
  const nullable = typeArr ? typeArr.includes("null") : false;
  if (Array.isArray(node["enum"])) {
    const values = (node["enum"] as unknown[]).filter((value) => value !== null);
    const out: JsonObject = { type: "STRING", enum: values };
    if (nullable) out["nullable"] = true;
    return out;
  }
  const t = String(typeArr ? typeArr.find((value) => value !== "null") : node["type"]);
  const out: JsonObject = { type: t.toUpperCase() };
  if (nullable) out["nullable"] = true;
  if (t === "object") {
    const properties: JsonObject = {};
    for (const [key, value] of Object.entries((node["properties"] as JsonObject) ?? {})) {
      properties[key] = toGeminiSchema(value as JsonObject);
    }
    out["properties"] = properties;
    if (Array.isArray(node["required"])) out["required"] = node["required"];
  } else if (t === "array") {
    out["items"] = toGeminiSchema((node["items"] as JsonObject) ?? { type: "string" });
  }
  return out;
}
