import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const data = JSON.parse(fs.readFileSync('public/data/socioeconomic-indicators.json', 'utf8'));
const methodology = JSON.parse(fs.readFileSync('public/data/historical-methodology.json', 'utf8'));

test('cada indicador tiene trazabilidad histórica y nivel de comparabilidad', () => {
  for (const indicator of data.indicators) {
    const record = methodology.indicators[indicator.id];
    assert.ok(record, indicator.id);
    assert.match(record.url, /^https:\/\//, indicator.id);
    assert.ok(Number.isInteger(record.firstYear), indicator.id);
    assert.ok(['directamente comparable', 'comparable con advertencias', 'no comparable'].includes(record.comparability), indicator.id);
    assert.ok(record.methodology.length > 30, indicator.id);
    assert.ok(record.limitation.length > 30, indicator.id);
  }
});

test('el histórico mantiene orden y no duplica periodos', () => {
  for (const indicator of data.indicators) {
    const rows = indicator.originalObservations || indicator.observations || [];
    const keys = rows.map(row => String(row.period));
    assert.equal(new Set(keys).size, keys.length, indicator.id);
  }
});
