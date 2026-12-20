import test from "node:test";
import assert from "node:assert/strict";
import { mergeIndicatorDataset } from "../scripts/indicator-history.mjs";

test("autonomía sustituye un ejercicio provisional por su liquidación definitiva", () => {
  const provisional = {
    indicators: [{ id: "equilibrio-financiero-seguridad-social", value: 77, period: "2025", observations: [{ period: "2025", value: 77, provisional: true }] }],
    snapshotDate: "2026-01-02",
  };
  const definitive = mergeIndicatorDataset(provisional, {
    "equilibrio-financiero-seguridad-social": [{ period: "2025", value: 78, provisional: false, publishedAt: "2027-01-15" }],
  });
  const rows = definitive.indicators[0].observations;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].value, 78);
  assert.equal(rows[0].provisional, false);
  assert.equal(rows[0].revised, true);
});
