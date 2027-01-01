const MONTHS = new Map([
  ['enero', 1], ['febrero', 2], ['marzo', 3], ['abril', 4],
  ['mayo', 5], ['junio', 6], ['julio', 7], ['agosto', 8],
  ['septiembre', 9], ['octubre', 10], ['noviembre', 11], ['diciembre', 12],
]);

function periodRank(period) {
  const text = String(period).toLowerCase();
  const year = Number(text.match(/\b(20\d{2})\b/)?.[1] || 0);
  const accumulatedQuarter = Number(text.match(/(?:t|q)[1-4]\s*[–-]\s*(?:t|q)([1-4])/i)?.[1] || 0);
  const quarter = accumulatedQuarter || Number(text.match(/(?:t|q)([1-4])\b/)?.[1] || 0);
  const month = [...MONTHS].find(([name]) => text.includes(name))?.[1] || 0;
  const accumulation = /acumulad[oa]/.test(text) ? 0.5 : 0;
  return year * 10000 + (quarter ? quarter * 100 : month * 10) + accumulation;
}

function periodKey(period) {
  return String(period)
    .toLowerCase()
    .replace(/\bmitad de\s+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function mergeIndicatorObservations(indicator, incoming) {
  const existing = Array.isArray(indicator.observations) ? indicator.observations : [];
  const byPeriod = new Map(existing.map(item => [periodKey(item.period), item]));
  for (const item of incoming || []) {
    if (!item || !item.period || typeof item.value !== 'number') continue;
    const key = periodKey(item.period);
    const previous = byPeriod.get(key);
    byPeriod.set(key, previous && previous.value === item.value
      ? previous
      : { ...previous, ...item, ingestedAt: item.ingestedAt || new Date().toISOString(), revised: Boolean(previous && previous.value !== item.value), statisticalChangeAt: item.ingestedAt || item.publishedAt || new Date().toISOString().slice(0, 10) });
  }
  const observations = [...byPeriod.values()].sort((a, b) => {
    const rankDifference = periodRank(a.period) - periodRank(b.period);
    return rankDifference || String(a.period).localeCompare(String(b.period), 'es');
  });
  if (observations.length < existing.length) throw new Error(`La actualización reduciría el histórico de ${indicator.id}`);
  const latest = observations.at(-1);
  const updated = latest ? { ...indicator, value: latest.value, period: latest.period, publishedAt: latest.publishedAt, observations } : { ...indicator, observations };
  if (observations.length) {
    const periods = observations.map(item => String(item.period));
    updated.historicalCoverage = {
      ...(indicator.historicalCoverage || {}),
      first: periods[0],
      last: periods.at(-1),
      observations: periods.length,
    };
  }
  return updated;
}

export function mergeIndicatorDataset(dataset, incomingById) {
  const indicators = dataset.indicators.map(indicator =>
    mergeIndicatorObservations(indicator, incomingById?.[indicator.id] || [])
  );
  const incomingDates = Object.values(incomingById || {})
    .flat()
    .map(item => item?.ingestedAt || item?.publishedAt)
    .filter(Boolean)
    .sort();
  return {
    ...dataset,
    snapshotDate: incomingDates.at(-1) || dataset.snapshotDate,
    indicators
  };
}
