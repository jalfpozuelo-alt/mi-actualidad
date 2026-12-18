import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const ipc = JSON.parse(fs.readFileSync('public/data/ipc.json', 'utf8'));

test('IPC contiene los 13 grupos y 45 subgrupos ECOICOP', () => {
  assert.equal(ipc.groups.length, 13);
  const subgroups = ipc.groups.flatMap(group => group.subgroups ?? []);
  assert.equal(subgroups.length, 45);
  assert.equal(new Set(subgroups.map(row => row.code)).size, 45);
});

test('IPC usa el periodo mensual más reciente disponible', () => {
  const periods = ipc.groups.flatMap(group => group.subgroups ?? [])
    .map(row => row.period).filter(Boolean).sort();
  assert.equal(ipc.latestMonth, periods.at(-1));
  assert.match(ipc.latestMonth, /^\d{4}-\d{2}$/);
});

test('ponderaciones de subgrupos suman cada grupo dentro del redondeo', () => {
  for (const group of ipc.groups) {
    const sum = (group.subgroups ?? []).reduce((total, row) => total + Number(row.weight || 0), 0);
    assert.ok(Math.abs(sum - Number(group.weight)) < 0.02, `${group.name}: ${sum} frente a ${group.weight}`);
  }
});
