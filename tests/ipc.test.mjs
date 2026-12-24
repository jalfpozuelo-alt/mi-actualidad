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

test('el histórico anual procede del IPC general nacional del INE y cubre 1962-2025 sin huecos', () => {
  const data = JSON.parse(fs.readFileSync('public/data/socioeconomic-indicators.json', 'utf8'));
  const indicator = data.indicators.find(item => item.id === 'ipc-general');
  assert.match(indicator.sourceUrl, /servicios\.ine\.es\/wstempus\/js\/ES\/DATOS_TABLA\/76134/);
  const annual = indicator.observations.filter(row => /^\d{4}$/.test(row.period));
  assert.equal(annual.length, 64);
  assert.deepEqual(annual.map(row => Number(row.period)), Array.from({length: 64}, (_, i) => 1962 + i));
  assert.equal(new Set(annual.map(row => row.period)).size, annual.length);
  assert.ok(annual.every(row => Number.isFinite(row.value)));
  assert.equal(indicator.historicalCoverage.first, '1962');
  assert.equal(indicator.historicalCoverage.last, '2025');
});

test('la coloración temporal asigna cada tramo al gobierno que correspondía', () => {
  const source = fs.readFileSync('src/IndicadoresSocioeconomicos.tsx', 'utf8');
  assert.match(source, /if \(d < 1976 \* 12 \+ 7\) return "Franquismo"/);
  assert.match(source, /if \(d < 1982 \* 12 \+ 11\) return "UCD"/);
  assert.match(source, /if \(d < 1996 \* 12\) return "PSOE"/);
  assert.match(source, /if \(d < 2004 \* 12 \+ 3\) return "PP"/);
  assert.match(source, /const palette: Record<string, string>/);
  assert.match(source, /sin atribuir causalidad política/i);
});
