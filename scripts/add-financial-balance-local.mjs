import fs from "node:fs";
const path = "public/data/socioeconomic-indicators.json";
const data = JSON.parse(fs.readFileSync(path, "utf8"));
if (data.indicators.some((item) => item.id === "equilibrio-financiero-seguridad-social")) process.exit(0);
const income = 210010;
const expenses = 202803;
const contributions = 158023;
const transfers = 45616;
const observation = {
  period: "Enero–octubre 2026",
  value: income - expenses,
  publishedAt: "2026-11-30",
  officialPublishedAt: "2026-11-30",
  provisional: true,
  income,
  expenses,
  contributions,
  transfers,
  deviationPct: ((income - expenses) / expenses) * 100,
  coveragePct: (contributions / expenses) * 100,
  transferSharePct: (transfers / income) * 100,
  balanceWithoutTransfers: income - transfers - expenses,
};
const indicator = {
  id: "equilibrio-financiero-seguridad-social",
  group: "Empleo",
  name: "Equilibrio financiero de la Seguridad Social",
  unit: "millones de euros",
  frequency: "Mensual acumulada",
  value: observation.value,
  previousValue: null,
  status: "verificado",
  period: observation.period,
  publishedAt: observation.publishedAt,
  officialPublishedAt: observation.officialPublishedAt,
  observations: [observation],
  sourceName: "Seguridad Social · Ejecución presupuestaria",
  sourceUrl: "https://revista.seg-social.es/-/ejecucion-presupuestaria-octubre-2026?redirect=/",
  query: { provider: "Seguridad Social", method: "official-execution", accounting: "derechos reconocidos netos y obligaciones reconocidas netas" },
  description: "Diferencia entre los ingresos y los gastos no financieros reconocidos del sistema en el periodo acumulado.",
  interpretation: "El saldo positivo indica que los ingresos no financieros reconocidos superan los gastos del periodo. La dependencia de transferencias y la cobertura mediante cotizaciones son magnitudes analíticas y no equivalen por sí solas a eficiencia o causalidad política.",
};
const position = data.indicators.findIndex((item) => item.id === "afiliacion");
data.indicators.splice(position < 0 ? data.indicators.length : position + 1, 0, indicator);
fs.writeFileSync(path, JSON.stringify(data, null, 2) + "\n");
