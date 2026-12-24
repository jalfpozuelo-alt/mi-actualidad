import test from "node:test";
import assert from "node:assert/strict";
import { mergeFinancialAnnualObservations, buildFinancialAnnualRow } from "../scripts/financial-autonomy-adapter.mjs";

test("adaptador anual incorpora ejercicio nuevo y revisa provisional sin duplicar", () => {
  const source = "fuente oficial de prueba";
  const old = [buildFinancialAnnualRow({ period: 2024, income: 100, expenses: 90, contributions: 70, transfers: 10, provisional: false, source }), buildFinancialAnnualRow({ period: 2025, income: 110, expenses: 100, contributions: 80, transfers: 12, provisional: true, source })];
  const updated = mergeFinancialAnnualObservations(old, [buildFinancialAnnualRow({ period: 2025, income: 115, expenses: 102, contributions: 84, transfers: 11, provisional: false, source }), buildFinancialAnnualRow({ period: 2026, income: 120, expenses: 105, contributions: 88, transfers: 12, provisional: true, source })]);
  assert.deepEqual(updated.map((row) => row.period), ["2024", "2025", "2026"]);
  assert.equal(updated.find((row) => row.period === "2025").provisional, false);
  assert.equal(updated.find((row) => row.period === "2025").revised, true);
});

test("la cobertura mediante cotizaciones usa cotizaciones sociales y gasto no financiero", () => {
  const row = buildFinancialAnnualRow({ period: 2026, income: 210010, expenses: 202803, contributions: 158023, transfers: 45616, provisional: true, source: "fuente oficial" });
  assert.ok(row.contributionCoveragePct > 70 && row.contributionCoveragePct < 80);
  assert.equal(Number(row.contributionCoveragePct.toFixed(2)), 77.92);
  assert.equal(row.autonomyPct.toFixed(2), "81.06");
  assert.equal(row.dependencePct.toFixed(2), "21.72");
});
