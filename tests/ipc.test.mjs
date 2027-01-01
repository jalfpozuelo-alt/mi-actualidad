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
  assert.ok(ipc.latestMonth >= periods.at(-1));
  if (!ipc.provisional) assert.equal(ipc.latestMonth, periods.at(-1));
  assert.match(ipc.latestMonth, /^\d{4}-\d{2}$/);
  assert.ok(ipc.latestMonth >= '2026-01');
});

test('ponderaciones de subgrupos suman cada grupo dentro del redondeo', () => {
  for (const group of ipc.groups) {
    const sum = (group.subgroups ?? []).reduce((total, row) => total + Number(row.weight || 0), 0);
    assert.ok(Math.abs(sum - Number(group.weight)) < 0.02, `${group.name}: ${sum} frente a ${group.weight}`);
  }
});

test('el histórico anual procede del IPC general nacional del INE y cubre todos los años cerrados sin huecos', () => {
  const data = JSON.parse(fs.readFileSync('public/data/socioeconomic-indicators.json', 'utf8'));
  const indicator = data.indicators.find(item => item.id === 'ipc-general');
  assert.match(indicator.sourceUrl, /servicios\.ine\.es\/wstempus\/js\/ES\/DATOS_TABLA\/76134/);
  const annual = indicator.observations.filter(row => /^\d{4}$/.test(row.period));
  const years = annual.map(row => Number(row.period));
  const firstYear = years[0];
  const lastYear = years.at(-1);
  assert.ok(lastYear >= 2025);
  assert.deepEqual(years, Array.from({length: lastYear - firstYear + 1}, (_, i) => firstYear + i));
  assert.equal(new Set(annual.map(row => row.period)).size, annual.length);
  assert.ok(annual.every(row => Number.isFinite(row.value)));
  assert.equal(indicator.historicalCoverage.first, '1962');
  assert.equal(indicator.historicalCoverage.last, String(lastYear));
  assert.ok(annual.every(row => row.sourceUrl === 'https://servicios.ine.es/wstempus/js/ES/DATOS_TABLA/76134'));
  assert.ok(annual.every(row => row.officialPublishedAt === null || /^\d{4}-12-\d{2}$/.test(row.officialPublishedAt)));
  assert.equal(annual.find(row => row.period === '1978').value, 16.5);
});

test('el adaptador anual solo acepta diciembre del IPC general nacional', () => {
  const source = fs.readFileSync('scripts/refresh-socioeconomic.mjs', 'utf8');
  assert.match(source, /Number\(item\.FK_Periodo\) === 12/);
  assert.doesNotMatch(source, /annualSeries\.Data\.map\(\(item\) => \(\{ period: String\(item\.Anyo\)/);
});

test('el gráfico y la tabla del IPC reutilizan exactamente la serie anual filtrada', () => {
  const source = fs.readFileSync('src/IndicadoresSocioeconomicos.tsx', 'utf8');
  assert.match(source, /<LineChart observations=\{historyFor\(i\)\}/);
  assert.match(source, /historyFor\(i\)\.map/);
  assert.match(source, /annual\.set\(String\(observation\.period\), observation\)/);
});

test('la interpretación de la pestaña IPC usa dinámicamente el último periodo y valor publicados', () => {
  const source = fs.readFileSync('src/IPC.tsx', 'utf8');
  assert.match(source, /const latestLabel=monthLabel\(data\.latestMonth\)/);
  assert.match(source, /const latestValue=fmt\(data\.general\.yearly\)/);
  assert.match(source, /corresponde a \{latestLabel\} y muestra una vari/);
});

test('IPC no lee datos nulos antes de comprobar la carga', () => {
  const source = fs.readFileSync('src/IPC.tsx', 'utf8');
  assert.match(source, /if\(!data\).*loadError/s);
  assert.ok(source.indexOf('if(!data)') < source.indexOf('data.latestMonth'));
});

test('IPC valida JSON incompleto y muestra un error controlado', () => {
  const source = fs.readFileSync('src/IPC.tsx', 'utf8');
  assert.match(source, /const isData=/);
  assert.match(source, /El JSON del IPC no tiene la estructura esperada/);
  assert.match(source, /No se pudo cargar el IPC/);
});

test('el renderizado principal no depende de dateStyle ni timeStyle de Safari', () => {
  const source = fs.readFileSync('src/main.tsx', 'utf8');
  assert.doesNotMatch(source, /dateStyle|timeStyle/);
  assert.match(source, /const formatDate=/);
});

test('los indicadores no dependen de Array.prototype.at en Safari antiguo', () => {
  const source = fs.readFileSync('src/IndicadoresSocioeconomicos.tsx', 'utf8');
  assert.doesNotMatch(source, /\.at\(/);
});

test('el fallback de arranque conserva el diagnóstico de la excepción real', () => {
  const source = fs.readFileSync('src/main.tsx', 'utf8');
  assert.match(source, /errorText/);
  assert.match(source, /componentDidCatch/);
  assert.doesNotMatch(source, /Estamos recargando la edici/);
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
