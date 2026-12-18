export function mergeIndicatorObservations(indicator, incoming) {
  const existing = Array.isArray(indicator.observations) ? indicator.observations : [];
  const byPeriod = new Map(existing.map(item => [item.period, item]));
  for (const item of incoming || []) {
    if (!item || !item.period || typeof item.value !== 'number') continue;
    const previous = byPeriod.get(item.period);
    byPeriod.set(item.period, previous && previous.value === item.value
      ? previous
      : { ...previous, ...item, ingestedAt: item.ingestedAt || new Date().toISOString(), revised: Boolean(previous && previous.value !== item.value) });
  }
  const observations = [...byPeriod.values()].sort((a, b) => String(a.period).localeCompare(String(b.period), 'es'));
  const latest = observations.at(-1);
  return latest ? { ...indicator, value: latest.value, period: latest.period, publishedAt: latest.publishedAt, observations } : { ...indicator, observations };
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
