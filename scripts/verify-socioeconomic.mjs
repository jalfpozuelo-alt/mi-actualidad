import fs from 'node:fs/promises';
import { buildIndicatorEvidence, classifyIndicatorQuality } from './indicator-quality.mjs';

const path = 'public/data/socioeconomic-indicators.json';
const data = JSON.parse(await fs.readFile(path, 'utf8'));
const checkedAt = new Date().toISOString();
const failures = [];

for (const indicator of data.indicators) {
  let sourceResponded = false;
  let reason = 'La fuente responde, pero este verificador aún no puede demostrar automáticamente que el periodo sea el último publicado.';
  try {
    const response = await fetch(indicator.sourceUrl, { signal: AbortSignal.timeout(45000) });
    sourceResponded = response.ok;
    if (!sourceResponded) reason = `La fuente respondió HTTP ${response.status}.`;
  } catch (error) {
    reason = error instanceof Error ? error.message : String(error);
    failures.push({ id: indicator.id, reason });
  }
  const state = classifyIndicatorQuality({
    sourceResponded,
    validValue: Number.isFinite(indicator.value),
    valueMatches: false,
    periodMatches: false,
    unitMatches: false,
    latestConfirmed: false,
  });
  indicator.qualityStatus = state;
  indicator.lastAttemptAt = checkedAt;
  indicator.lastVerifiedAt = state === 'verified' ? checkedAt : indicator.lastVerifiedAt || null;
  indicator.qualityMessage = reason;
  indicator.verificationEvidence = buildIndicatorEvidence({
    indicator,
    checkedAt,
    state,
    reason,
    sourceResponded,
    retrieved: { period: indicator.period, value: indicator.value, unit: indicator.unit, officialPublishedAt: indicator.officialPublishedAt },
  });
}

await fs.writeFile(path, JSON.stringify(data, null, 2) + '\n');
console.log(JSON.stringify({ checked: data.indicators.length, failures, states: Object.groupBy(data.indicators, i => i.qualityStatus) }, null, 2));
