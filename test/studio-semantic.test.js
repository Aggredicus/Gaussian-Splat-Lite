import assert from "node:assert/strict";
import test from "node:test";
import { semanticKey, semanticLabel, semanticOptions, upsertSemanticRecord, validateSemanticRecords } from "../studio/semantic.js";

const record = { field: "object_id", value: 8, label: "Tree", category: "Tree", species: "Oak", notes: "", hidden: false, tint: null };

test("object and part IDs occupy separate namespaces", () => {
  assert.notEqual(semanticKey("object_id", 8), semanticKey("part_id", 8));
  assert.throws(() => semanticKey("object_id", -1));
  assert.throws(() => semanticKey("part_id", 1.5));
  assert.throws(() => semanticKey("unknown", 1));
});
test("labels use capture metadata and fall back to raw IDs", () => {
  const splats = { extra: { labeling: { objects: [{ object_id: 8, name: "Oak" }, { object_id: 8, name: "Duplicate" }], parts: [{ part_id: 65, name: "Canopy" }] } } };
  assert.equal(semanticLabel(splats, "object_id", 8), "Oak");
  assert.equal(semanticLabel(splats, "part_id", 65), "Canopy");
  assert.equal(semanticLabel(splats, "object_id", 99), "object_id 99");
  assert.equal(semanticOptions(splats).length, 2);
});
test("upsert preserves input and isolates object and part annotations", () => {
  const original = [record];
  const next = upsertSemanticRecord(original, { ...record, hidden: true });
  assert.equal(original[0].hidden, false);
  assert.equal(next.length, 1);
  assert.equal(next[0].hidden, true);
  const both = upsertSemanticRecord(next, { ...record, field: "part_id" });
  assert.equal(both.length, 2);
  assert.deepEqual(validateSemanticRecords(JSON.parse(JSON.stringify(both))), both);
});
test("malformed, duplicate and oversized records are rejected", () => {
  for (const patch of [{ value: -2 }, { tint: "red" }, { category: "Unknown" }, { notes: "x".repeat(4001) }, { hidden: "true" }]) {
    assert.throws(() => validateSemanticRecords([{ ...record, ...patch }]));
  }
  assert.throws(() => validateSemanticRecords([record, record]));
  assert.throws(() => validateSemanticRecords(Array.from({ length: 257 }, (_, value) => ({ ...record, value }))));
});
