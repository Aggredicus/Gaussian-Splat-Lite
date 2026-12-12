// Serializable, model-scoped semantic annotations. No renderer dependency.
export const MAX_SEMANTIC_RECORDS = 256;
const FIELDS = ["object_id", "part_id"];
export const CATEGORIES = ["Unclassified", "Building", "Tree", "Shrub", "Groundcover", "Terrain", "Water", "Infrastructure", "Other"];

export function semanticKey(field, value) {
  if (!FIELDS.includes(field) || !Number.isSafeInteger(value) || value < 0 || value > 0xffffffff) {
    throw new Error("Invalid categorical ID");
  }
  return field + ":" + value;
}

export function semanticLabel(splats, field, value) {
  semanticKey(field, value);
  const key = field === "object_id" ? "objects" : "parts";
  const records = splats?.extra?.labeling?.[key] ?? splats?.sceneExtra?.labeling?.[key];
  const label = Array.isArray(records) ? records.find((r) => r?.[field] === value)?.name : undefined;
  return typeof label === "string" && label.trim() ? label.slice(0, 240) : field + " " + value;
}

export function semanticOptions(splats) {
  const result = [];
  const seen = new Set();
  for (const field of FIELDS) {
    const key = field === "object_id" ? "objects" : "parts";
    const rows = splats?.extra?.labeling?.[key] ?? splats?.sceneExtra?.labeling?.[key];
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      const value = row?.[field];
      if (!Number.isSafeInteger(value) || value < 0 || value > 0xffffffff) continue;
      const id = semanticKey(field, value);
      if (seen.has(id)) continue;
      seen.add(id);
      const label = typeof row.name === "string" && row.name.trim() ? row.name.slice(0, 240) : field + " " + value;
      result.push({ field, value, label });
      if (result.length >= 4096) return result;
    }
  }
  return result;
}

export function validateSemanticRecords(records) {
  if (!Array.isArray(records) || records.length > MAX_SEMANTIC_RECORDS) throw new Error("Invalid semantic record count");
  const seen = new Set();
  for (const r of records) {
    if (!r || typeof r !== "object") throw new Error("Invalid semantic record");
    const key = semanticKey(r.field, r.value);
    if (seen.has(key)) throw new Error("Duplicate semantic ID");
    seen.add(key);
    if (!CATEGORIES.includes(r.category) || typeof r.label !== "string" || r.label.length > 240 ||
      typeof r.species !== "string" || r.species.length > 240 ||
      typeof r.notes !== "string" || r.notes.length > 4000 ||
      typeof r.hidden !== "boolean" ||
      !(r.tint === null || (typeof r.tint === "string" && /^#[0-9a-f]{6}$/i.test(r.tint)))) throw new Error("Invalid semantic record fields");
  }
  return records;
}

export function upsertSemanticRecord(records, record) {
  const key = semanticKey(record.field, record.value);
  const next = records.filter((r) => semanticKey(r.field, r.value) !== key);
  next.push({ ...record });
  return validateSemanticRecords(next);
}
