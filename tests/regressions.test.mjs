import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const feedCollector = fs.readFileSync('scripts/collect-feeds.mjs', 'utf8');
const onThisDay = fs.readFileSync('scripts/collect-on-this-day.mjs', 'utf8');
const newsStatus = fs.readFileSync('api/status.ts', 'utf8');
const app = fs.readFileSync('src/main.tsx', 'utf8');
const bulletinWorkflow = fs.readFileSync('.github/workflows/generate.yml', 'utf8');
const deploymentWorkflow = fs.readFileSync('.github/workflows/deploy.yml', 'utf8');
const ipcRefresh = fs.readFileSync('scripts/refresh-ipc.mjs', 'utf8');
const indicatorsComponent = fs.readFileSync('src/IndicadoresSocioeconomicos.tsx', 'utf8');
const styles = fs.readFileSync('src/styles.css', 'utf8');
const statusApi = fs.readFileSync('api/status.ts', 'utf8');
const socioeconomicRefresh = fs.readFileSync('scripts/refresh-socioeconomic.mjs', 'utf8');

test('el seguimiento valida respuestas HTTP y JSON y reintenta', () => {
  assert.match(indicatorsComponent, /fetchRefreshJson/);
  assert.match(indicatorsComponent, /Respuesta no JSON/);
  assert.match(indicatorsComponent, /HTTP \$\{response\.status\}/);
  assert.match(statusApi, /api\.vercel\.com\/v6\/deployments\?projectId=\$\{/);
  assert.doesNotMatch(statusApi, /fetch\(\\`https:\/\/api\.vercel\.com/);
});

test('autonomía financiera nunca presenta el saldo monetario como porcentaje', () => {
  assert.match(indicatorsComponent, /displayedIndicator\(i\)/);
  assert.match(indicatorsComponent, /unit: "%"/);
  assert.match(indicatorsComponent, /autonomyPct/);
  const financial = JSON.parse(fs.readFileSync('public/data/socioeconomic-indicators.json', 'utf8')).indicators.find(i => i.id === 'equilibrio-financiero-seguridad-social');
  const latest = financial.observations.find(o => /2026/.test(o.period));
  assert.notEqual(latest.value, latest.autonomyPct);
  assert.equal(typeof latest.autonomyPct, 'number');
});

test('gráfico y Ver datos comparten la misma serie histórica', () => {
  assert.match(indicatorsComponent, /<LineChart observations=\{historyFor\(i\)\}/);
  assert.match(indicatorsComponent, /historyFor\(i\)\.map/);
});

test('las fichas internacionales conservan el tamaño común en escritorio y móvil', () => {
  assert.doesNotMatch(styles, /body:has\(nav button:nth-child\(2\)\.active\).*height:350px/);
  assert.doesNotMatch(styles, /body:has\(nav button:nth-child\(2\)\.active\).*overflow:hidden/);
  assert.match(styles, /\.card\{background:#fffdf8;padding:18px;min-height:350px;display:flex;flex-direction:column/);
  assert.match(styles, /\.storyImage\{display:block;width:calc\(100% \+ 36px\);height:170px;object-fit:cover/);
});

test('los conectores estadísticos específicos prevalecen sobre el fallback de notas', () => {
  const fallback = socioeconomicRefresh.indexOf('...Object.fromEntries(');
  const realGdp = socioeconomicRefresh.indexOf('"pib-real": fetchRealGdpAnnual');
  const ipc = socioeconomicRefresh.indexOf('"ipc-general": fetchIpcAnnual');
  assert.ok(fallback >= 0 && realGdp > fallback && ipc > fallback);
});

test('el seguimiento registra el instante antes de lanzar GitHub', () => {
  const mark = indicatorsComponent.indexOf('const startedAt = new Date(Date.now() - 10_000)');
  const dispatch = indicatorsComponent.indexOf('fetch("./api/refresh-indicators"');
  assert.ok(mark >= 0 && mark < dispatch);
});

test('la descarga del INE usa timeout, reintentos y valida la respuesta JSON', () => {
  assert.match(ipcRefresh, /REQUEST_TIMEOUT_MS=45_000/);
  assert.match(ipcRefresh, /MAX_RETRIES=3/);
  assert.match(ipcRefresh, /AbortController/);
  assert.match(ipcRefresh, /JSON\.parse\(text\)/);
  assert.match(ipcRefresh, /catálogo IPC página/);
});

test('las fuentes no españolas se traducen antes de validar el idioma', () => {
  assert.match(feedCollector, /const sourceLanguage = this\.language \|\| 'en';/);
  assert.doesNotMatch(feedCollector, /spanishWords/);
  assert.match(feedCollector, /createdAt/);
  assert.match(feedCollector, /translationRequestTimeout = 2_500/);
  assert.match(feedCollector, /translationTitleTimeout = 8_000/);
  assert.match(feedCollector, /withTimeout\(translateTitle\.call\(source, originalTitle\), translationTitleTimeout/);
  assert.match(feedCollector, /deadline = Date\.now\(\) \+ 150_000/);
});

test('la sección de tecnología exige un tema tecnológico y el catálogo equilibra perfiles editoriales', () => {
  assert.match(feedCollector, /isTechnologyTitle\(title\)/);
  assert.match(feedCollector, /countryCount >= \(editorial\.maxItemsPerCountry \|\| 6\)/);
  assert.match(feedCollector, /profileCount >= \(editorial\.maxItemsPerProfile \|\| 2\)/);
  assert.match(app, /sorted\.slice\(0,10\)/);
});

test('las fuentes RSS se pueden abortar sin dejar peticiones colgadas', () => {
  assert.match(feedCollector, /fetchFeedText = async url/);
  assert.match(feedCollector, /AbortSignal\.timeout\(10_000\)/);
  assert.match(feedCollector, /parser\.parseString\(xml\)/);
  assert.doesNotMatch(feedCollector, /parser\.parseURL\(/);
});

test('NHK registra el RSS y solo publica titulares traducidos', () => {
  assert.match(feedCollector, /source\.id === 'nhk-world-japan'/);
  assert.match(feedCollector, /nhkRss = \{ response: true, titles:/);
  assert.match(feedCollector, /translate\.googleapis\.com\/translate_a\/single/);
  assert.match(feedCollector, /nhkSuccess/);
  assert.match(feedCollector, /if \(!translatedTitle && !spanishSources\.has\(source\.id\)\)/);
  assert.match(feedCollector, /if \(!title \|\| containsCjk\(title\)\) continue/);
});

test('Japón usa Japan Times reciente y NHK alternativo con ventana de actualidad', () => {
  const sources = JSON.parse(fs.readFileSync('config/sources-extra.json', 'utf8')).sources;
  const nhk = sources.find(source => source.id === 'nhk-world-japan');
  const japanTimes = sources.find(source => source.id === 'japan-times');
  assert.equal(nhk.url, 'https://www.nhk.or.jp/rss/news/cat0.xml');
  assert.equal(japanTimes.url, 'https://www.japantimes.co.jp/feed/');
  assert.equal(japanTimes.language, 'en');
  assert.equal(japanTimes.country, 'Japón');
  assert.equal(japanTimes.countryCode, 'JP');
  assert.match(feedCollector, /normalizeCountry/);
  assert.match(feedCollector, /translateTitle\.call\(source, originalTitle\)/);
  assert.match(feedCollector, /this\.id === 'nhk-world-japan' \|\| this\.id === 'japan-times'/);
  assert.match(feedCollector, /sl=\$\{sourceLanguage\}/);
  assert.match(feedCollector, /Date\.now\(\) - new Date\(publishedAt\)\.getTime\(\) > maxAgeDays \* 86400000/);
  assert.match(feedCollector, /maxAgeDays/);
});

test('un fallo de efemérides conserva la última edición válida', () => {
  assert.match(onThisDay, /public\/data\/on-this-day\.json/);
  assert.match(onThisDay, /Se conserva la última edición válida/);
  assert.match(onThisDay, /new Map\(rawItems\.map/);
});

test('el estado de noticias se asocia a la solicitud actual y devuelve la conclusión real', () => {
  assert.match(newsStatus, /searchParams\.get\('after'\)/);
  assert.match(newsStatus, /conclusion:run\.conclusion/);
  assert.match(app, /status\?after=/);
});

test('las ejecuciones no se cancelan entre sí y Pages usa el artefacto estándar', () => {
  assert.match(bulletinWorkflow, /cancel-in-progress: false/);
  assert.match(deploymentWorkflow, /actions\/upload-pages-artifact@v3/);
  assert.doesNotMatch(deploymentWorkflow, /artifact_name:|name: github-pages-/);
  assert.doesNotMatch(deploymentWorkflow, /workflow_run:/);
});


test('cada noticia transporta el perfil editorial de su fuente', () => {
  assert.match(feedCollector, /editorialProfile: source\.editorialProfile/);
  assert.match(app, /editorialProfiles:Record/);
});

test('la verificación de Vercel exige el commit exacto', () => {
  const status = fs.readFileSync('api/status.ts', 'utf8');
  assert.match(status, /meta\?\.githubCommitSha===sha/);
  assert.doesNotMatch(status, /createdAt\|\|0\).*after/);
});

test('el refresco conserva afiliación ante un XLS histórico incompleto y excluye años IPC no cerrados', () => {
  assert.match(socioeconomicRefresh, /histórico incompleto/);
  assert.match(socioeconomicRefresh, /completeAffiliationHistory\(indicator\.originalObservations\)/);
  assert.match(socioeconomicRefresh, /lastCompleteYear = new Date\(\)\.getUTCFullYear\(\) - 1/);
});

test('la extracción financiera ancla las cotizaciones al importe oficial y las tarjetas usan el valor mostrado', () => {
  assert.match(socioeconomicRefresh, /cotizaciones sociales/);
  assert.match(socioeconomicRefresh, /ascienden a/);
  assert.match(indicatorsComponent, /dynamicInterpretation\(i, displayedIndicator\(i\)\)/);
});

