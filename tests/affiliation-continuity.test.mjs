import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const dataset = JSON.parse(fs.readFileSync("public/data/socioeconomic-indicators.json", "utf8"));
const indicator = dataset.indicators.find((item) => item.id === "afiliacion");

test("afiliación local conserva el histórico mensual oficial", () => {
  assert.ok(indicator.originalObservations.length >= 311);
  assert.equal(indicator.originalObservations[0].period, "Enero 2001");
  assert.equal(indicator.originalObservations.at(-1).period, "Noviembre 2026");
});

test("una publicación repetida no duplica observaciones", () => {
  const rows = [...indicator.originalObservations, indicator.originalObservations.at(-1)];
  const unique = [...new Map(rows.map((row) => [row.period, row])).values()];
  assert.equal(unique.length, indicator.originalObservations.length);
});

test("las variaciones mensual e interanual están presentes desde que existe comparación", () => {
  const rows = indicator.originalObservations;
  assert.equal(rows[0].yearlyChangePct == null, true);
  assert.equal(typeof rows[12].yearlyChangePct, "number");
  assert.equal(typeof rows.at(-1).monthlyChangePct, "number");
});

test("un periodo antiguo no sustituye al último periodo", () => {
  const rows = indicator.originalObservations;
  const months = new Map(["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"].map((month, index) => [month, index]));
  const order = (period) => { const [month, year] = period.split(" "); return Number(year) * 12 + months.get(month); };
  const latest = rows.reduce((a, b) => (order(a.period) > order(b.period) ? a : b));
  assert.equal(latest.period, "Noviembre 2026");
});

test("el histórico de afiliación publicado conserva una serie completa", () => {
  assert.equal(indicator.originalObservations[0].period, "Enero 2001");
  assert.ok(indicator.originalObservations.length >= 311);
  assert.equal(new Set(indicator.originalObservations.map((row) => row.period)).size, indicator.originalObservations.length);
});
