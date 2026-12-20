export function mergeFinancialAnnualObservations(existing, incoming) {
  const byPeriod = new Map((existing || []).map((row) => [String(row.period), row]));
  for (const row of incoming || []) {
    if (!/^\d{4}$/.test(String(row.period)) || !Number.isFinite(row.value)) continue;
    const previous = byPeriod.get(String(row.period));
    byPeriod.set(String(row.period), previous ? { ...previous, ...row, revised: previous.value !== row.value } : row);
  }
  return [...byPeriod.values()].sort((a, b) => String(a.period).localeCompare(String(b.period)));
}

export function buildFinancialAnnualRow({ period, income, expenses, contributions, transfers, provisional, source }) {
  return {
    period: String(period), value: income - expenses, income, expenses, contributions, transfers,
    autonomyPct: (income - transfers) / expenses * 100,
    dependencePct: transfers / income * 100,
    contributionCoveragePct: contributions / expenses * 100,
    provisional: Boolean(provisional), source,
  };
}

