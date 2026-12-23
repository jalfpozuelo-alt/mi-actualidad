export const QUALITY_STATES = ['verified', 'pending', 'stale', 'unavailable'];

export function classifyIndicatorQuality({
  sourceResponded,
  validValue,
  valueMatches,
  periodMatches,
  unitMatches,
  latestConfirmed,
  sourcePeriodNewer = false,
}) {
  if (!sourceResponded || !validValue) return 'unavailable';
  if (sourcePeriodNewer) return 'stale';
  if (valueMatches && periodMatches && unitMatches && latestConfirmed) return 'verified';
  return 'pending';
}

export function buildIndicatorEvidence({ indicator, checkedAt, state, reason, sourceResponded, retrieved }) {
  return {
    source: indicator.sourceName,
    url: indicator.sourceUrl,
    period: retrieved?.period || indicator.period || null,
    value: retrieved?.value ?? indicator.value ?? null,
    unit: retrieved?.unit || indicator.unit || null,
    officialPublishedAt: retrieved?.officialPublishedAt || indicator.officialPublishedAt || null,
    checkedAt,
    state,
    reason,
    sourceResponded,
  };
}
