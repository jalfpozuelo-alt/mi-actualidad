import fs from "node:fs/promises";
import { mergeIndicatorDataset } from "./indicator-history.mjs";
const DATA = "public/data/socioeconomic-indicators.json";
async function fetchEurostatDeficit(indicator) {
  return fetchEurostatSeries("gov_10dd_edpt1", {
    geo: "ES",
    unit: "PC_GDP",
    na_item: "B9",
    sector: "S13",
    sinceTimePeriod: "2000",
  });
}
async function fetchEurostatSeries(dataset, params) {
  const response = await fetch(
    `https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/${dataset}?${new URLSearchParams(params)}`,
  );
  if (!response.ok) throw new Error(`Eurostat ${dataset} no disponible`);
  const json = await response.json();
  const index = json.dimension?.time?.category?.index || {};
  const raw = json.value || {};
  const get = (n) => Number(Array.isArray(raw) ? raw[n] : raw[String(n)]);
  const publishedAt = new Date().toISOString().slice(0, 10);
  const rows = Object.entries(index)
    .sort((a, b) => a[1] - b[1])
    .map(([period, n]) => ({
      period,
      value: get(n),
      publishedAt,
      provisional: false,
    }))
    .filter((x) => Number.isFinite(x.value));
  if (!rows.length)
    throw new Error(`Eurostat ${dataset} no devolvió observaciones`);
  return rows;
}
async function fetchOfficialPageValue(indicator, pattern, label) {
  const response = await fetch(indicator.sourceUrl, {
    headers: {
      "user-agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36",
    },
  });
  if (!response.ok) throw new Error(`${label}: fuente no disponible`);
  const text = (await response.text())
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ");
  const match = text.match(pattern);
  if (!match) throw new Error(`${label}: no se encontró un valor verificable`);
  const value = Number(match[1].replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(value)) throw new Error(`${label}: valor no numérico`);
  return [
    {
      period: indicator.period || new Date().toISOString().slice(0, 7),
      value,
      publishedAt: new Date().toISOString().slice(0, 10),
      provisional: false,
    },
  ];
}
async function fetchSepe(indicator) {
  return fetchOfficialPageValue(
    indicator,
    /se sit[uú]a en\s*([\d.]+)/i,
    "SEPE",
  );
}
async function fetchSeguridadSocial(indicator) {
  return fetchOfficialPageValue(
    indicator,
    /(?:alcanza|registra)\s+los\s+([\d.]+)\s+(?:ocupados|afiliados)/i,
    "Seguridad Social",
  );
}
const PAGE_RULES = {
  "pib-real": {
    label: "PIB real",
    pattern: /PIB[\s\S]{0,500}?([+-]?\d+(?:[.,]\d+)?)\s*%/i,
  },
  "ipc-general": {
    label: "IPC",
    pattern: /(?:IPC|inflaci[oó]n)[\s\S]{0,500}?([+-]?\d+(?:[.,]\d+)?)\s*%/i,
  },
  "coste-salarial-real": {
    label: "ETCL",
    pattern: /coste salarial[\s\S]{0,500}?([+-]?\d+(?:[.,]\d+)?)\s*%/i,
  },
  vivienda: {
    label: "IPV",
    pattern:
      /(?:precio de la vivienda|IPV)[\s\S]{0,500}?([+-]?\d+(?:[.,]\d+)?)\s*%/i,
  },
  "deuda-publica": {
    label: "deuda pública",
    pattern: /deuda[^%]{0,120}?([+-]?\d+(?:[.,]\d+)?)\s*%\s*(?:del )?PIB/i,
  },
  "produccion-industrial": {
    label: "IPI",
    pattern:
      /producci[oó]n industrial[\s\S]{0,500}?([+-]?\d+(?:[.,]\d+)?)\s*%/i,
  },
  "comercio-minorista": {
    label: "ICM",
    pattern: /comercio minorista[\s\S]{0,500}?([+-]?\d+(?:[.,]\d+)?)\s*%/i,
  },
  "pension-media": {
    label: "pensión media",
    pattern: /pensi[oó]n media[\s\S]{0,500}?([\d.]+(?:,\d+)?)/i,
  },
  "pensionistas-total": {
    label: "personas pensionistas",
    pattern: /([\d.,]+)\s+millones de personas pensionistas/i,
  },
  "coste-pensiones-mensual": {
    label: "coste mensual de pensiones",
    pattern: /nómina[^\d]{0,80}([\d.,]+)\s+millones de euros/i,
  },
  "pension-jubilacion-media": {
    label: "pensión media de jubilación",
    pattern:
      /pensi[oó]n media de jubilaci[oó]n[\s\S]{0,500}?([\d.]+(?:,[\d]+)?)\s*(?:euros?|€)/i,
  },
  smi: {
    label: "SMI",
    pattern: /salario m[ií]nimo[\s\S]{0,800}?([\d.]+(?:,\d+)?)\s*(?:euros?|€)/i,
  },
  "productividad-hora": {
    label: "productividad",
    pattern: /productividad[\s\S]{0,500}?([+-]?\d+(?:[.,]\d+)?)\s*%/i,
  },
  "salario-medio": {
    label: "salario medio",
    pattern: /salario medio[\s\S]{0,500}?([\d.]+(?:,\d+)?)/i,
  } /* El Gini se obtiene mediante la tabla estructurada ilc_di12. */,
};
const VALUE_RANGES = {
  smi: [700, 3000],
  "pension-jubilacion-media": [500, 4000],
  "pension-media": [400, 4000],
  "salario-medio": [500, 10000],
  "pensionistas-total": [1000000, 20000000],
  "coste-pensiones-mensual": [1000, 30000],
  gini: [0, 100],
  "tasa-paro-epa": [0, 50],
  "productividad-hora": [-50, 50],
};
function assertPlausibleValue(indicator, value) {
  const range = VALUE_RANGES[indicator.id];
  if (range && (value < range[0] || value > range[1])) {
    throw new Error(
      `${indicator.id}: valor fuera de rango (${value}); se conserva el último dato válido`,
    );
  }
  return value;
}
function parseLocalizedNumber(value) {
  const normalized = String(value).replace(/\./g, "").replace(",", ".");
  const result = Number(normalized);
  if (!Number.isFinite(result)) throw new Error("valor no numérico");
  return result;
}
async function fetchReleaseValue(indicator) {
  const rule = PAGE_RULES[indicator.id];
  if (!rule) throw new Error(`${indicator.id}: falta regla de extracción`);
  const response = await fetch(indicator.sourceUrl, {
    headers: {
      "user-agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36",
    },
  });
  if (!response.ok)
    throw new Error(`${rule.label}: fuente respondió ${response.status}`);
  const raw = await response.text();
  const text = raw
    .replace(new RegExp("<script[\s\S]*?</script>", "gi"), " ")
    .replace(new RegExp("<style[\s\S]*?</style>", "gi"), " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ");
  const match = text.match(rule.pattern);
  if (!match)
    throw new Error(`${rule.label}: no hay dato publicado identificable`);
  let value = parseLocalizedNumber(match[1]);
  if (indicator.id === "pensionistas-total" && value < 100) value *= 1000000;
  value = assertPlausibleValue(indicator, value);
  const period = indicator.period || new Date().toISOString().slice(0, 10);
  return [
    {
      period,
      value,
      publishedAt: new Date().toISOString().slice(0, 10),
      provisional: true,
    },
  ];
}
async function fetchRealGdpAnnual(indicator) {
  const url =
    "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/nama_10_gdp?geo=ES&na_item=B1GQ&unit=CLV_PCH_PRE&freq=A&sinceTimePeriod=2000";
  const response = await fetch(url);
  if (!response.ok) throw new Error("Eurostat PIB real anual no disponible");
  const json = await response.json();
  const timeIndex = json.dimension?.time?.category?.index || {};
  const raw = json.value;
  const getValue = (index) =>
    Array.isArray(raw) ? raw[index] : raw?.[String(index)];
  const rows = Object.entries(timeIndex)
    .map(([year, index]) => ({
      year: Number(year),
      value: Number(getValue(index)),
    }))
    .filter((row) => row.year >= 2000 && Number.isFinite(row.value))
    .sort((a, b) => a.year - b.year);
  if (rows.length < 10)
    throw new Error(
      `Eurostat PIB real anual: solo devolvió ${rows.length} observaciones`,
    );
  const levelResponse = await fetch(
    "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/namq_10_gdp?geo=ES&na_item=B1GQ&unit=CLV_I15&freq=Q&sinceTimePeriod=2000",
  );
  if (levelResponse.ok) {
    const levelJson = await levelResponse.json();
    const timeIndex = levelJson.dimension?.time?.category?.index || {};
    const rawLevels = levelJson.value || {};
    const levelRows = Object.entries(timeIndex)
      .map(([period, index]) => ({
        period,
        value: Number(
          Array.isArray(rawLevels)
            ? rawLevels[index]
            : rawLevels[String(index)],
        ),
      }))
      .filter(
        (x) => String(x.period).includes('-Q') && Number.isFinite(x.value),
      );
    const latestQuarter = levelRows
      .filter((x) => x.period.startsWith(String(new Date().getUTCFullYear())))
      .sort((a, b) => a.period.localeCompare(b.period))
      .at(-1);
    if (latestQuarter) {
      const year = latestQuarter.period.slice(0, 4);
      const quarter = Number(latestQuarter.period.slice(-1));
      const current = levelRows.filter(
        (x) =>
          x.period.startsWith(year) && Number(x.period.slice(-1)) <= quarter,
      );
      const previous = levelRows.filter(
        (x) =>
          x.period.startsWith(String(Number(year) - 1)) &&
          Number(x.period.slice(-1)) <= quarter,
      );
      if (current.length === previous.length && current.length) {
        const currentAverage =
          current.reduce((sum, x) => sum + x.value, 0) / current.length;
        const previousAverage =
          previous.reduce((sum, x) => sum + x.value, 0) / previous.length;
        rows.push({
          year: Number(year),
          value: (currentAverage / previousAverage - 1) * 100,
          periodLabel: `${year} T1–T${quarter} acumulado`,
        });
      }
    }
  }
  return rows.map((row) => ({
    period: row.periodLabel || String(row.year),
    value: row.value,
    publishedAt: new Date().toISOString().slice(0, 10),
    provisional: false,
  }));
}
async function fetchIneSeries(indicator) {
  const seriesId = indicator.query?.seriesId;
  if (!seriesId) throw new Error("INE: falta seriesId configurado");
  /* 400 monthly observations cover the requested 2000-to-present window; the final filter below also protects the dataset if INE returns older data. */ const url = `https://servicios.ine.es/wstempus/js/ES/DATOS_SERIE/${seriesId}?date=20000101:`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`INE no disponible para ${seriesId}`);
  const json = await response.json();
  const series = Array.isArray(json) ? json[0] : json;
  const values = series?.Data || series?.data || [];
  return values
    .map((item) => {
      const year = item.Anyo ?? item.anyo ?? item.Anno ?? item.anno;
      const rawPeriod =
        item.T3_Periodo ??
        item.Periodo ??
        item.periodo ??
        item.Fecha ??
        item.fecha ??
        "";
      const period =
        String(rawPeriod).match(/\d{4}/)?.[0] === String(year)
          ? String(rawPeriod)
          : year
            ? `${year} ${String(rawPeriod)}`
            : String(rawPeriod);
      return {
        period,
        value: Number(
          String(item.Valor ?? item.value ?? item.ValorNumerico ?? "").replace(
            ",",
            ".",
          ),
        ),
        publishedAt: new Date().toISOString().slice(0, 10),
        provisional: false,
      };
    })
    .filter(
      (item) =>
        item.period &&
        Number.isFinite(item.value) &&
        Number((item.period.match(/\d{4}/) || ["0"])[0]) >= 2000,
    );
}
function collectObjects(value, out = []) {
  if (Array.isArray(value)) {
    for (const item of value) collectObjects(item, out);
    return out;
  }
  if (value && typeof value === "object") {
    out.push(value);
    for (const child of Object.values(value)) collectObjects(child, out);
  }
  return out;
}
async function fetchIpcAnnual(indicator) {
  const pages = await Promise.all(
    [1, 2, 3, 4].map(async (page) => {
      const response = await fetch(
        `https://servicios.ine.es/wstempus/js/ES/SERIES_OPERACION/IPC?page=${page}`,
      );
      if (!response.ok)
        throw new Error(`INE IPC catálogo no disponible (${response.status})`);
      return response.json();
    }),
  );
  const candidates = pages
    .flatMap((page) => collectObjects(page))
    .filter((item) => {
      const text = Object.values(item)
        .filter((v) => typeof v === "string")
        .join(" ")
        .toLowerCase();
      return (
        /general/.test(text) &&
        /anual|interanual/.test(text) &&
        /nacional/.test(text)
      );
    });
  const found = candidates
    .map((item) => {
      const text = Object.values(item)
        .filter((v) => typeof v === "string")
        .join(" ")
        .toLowerCase();
      const score =
        (/variación anual|variacion anual|tasa anual|interanual/.test(text)
          ? 8
          : 0) +
        (/índice general nacional|indice general nacional/.test(text) ? 6 : 0) +
        (/tasa de variación/.test(text) ? 2 : 0);
      return { item, score };
    })
    .filter((x) => typeof (x.item.COD || x.item.Id || x.item.id) === "string")
    .sort((a, b) => b.score - a.score)[0]?.item;
  const seriesId = found?.COD || found?.Id || found?.id;
  if (!seriesId)
    throw new Error(
      "INE IPC: no se encontró la serie anual del índice general",
    );
  return fetchIneSeries({
    ...indicator,
    query: { ...indicator.query, seriesId },
  });
}
const adapters = {
  "deficit-publico": fetchEurostatDeficit,
  arope: (indicator) =>
    fetchEurostatSeries("ilc_peps01n", {
      geo: "ES",
      freq: "A",
      unit: "PC",
      age: "TOTAL",
      sex: "T",
      sinceTimePeriod: "2000",
    }),
  gini: (indicator) =>
    fetchEurostatSeries("ilc_di12", {
      geo: "ES",
      freq: "A",
      age: "TOTAL",
      statinfo: "GINI_HND",
      sinceTimePeriod: "2000",
    }),
  "tasa-paro-epa": fetchIneSeries,
  "pib-tasa-interanual": fetchIneSeries,
  "pib-real": fetchRealGdpAnnual,
  "ipc-general": fetchIpcAnnual,
  "paro-registrado": fetchSepe,
  afiliacion: fetchSeguridadSocial,
  ...Object.fromEntries(
    Object.keys(PAGE_RULES).map((id) => [id, fetchReleaseValue]),
  ),
};
const dataset = JSON.parse(await fs.readFile(DATA, "utf8"));
const incoming = {};
const checked = [];
const errors = [];
async function checkSource(indicator) {
  if (!indicator.sourceUrl) throw new Error("falta fuente oficial");
  const response = await fetch(indicator.sourceUrl, {
    headers: {
      "user-agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36",
    },
  });
  if (!response.ok)
    throw new Error(`fuente oficial respondió ${response.status}`);
  return [];
}
for (const indicator of dataset.indicators) {
  const adapter = adapters[indicator.id] || checkSource;
  try {
    if (indicator.id === "deficit-publico")
      indicator.query = {
        provider: "Eurostat",
        dataset: "gov_10dd_edpt1",
        geo: "ES",
        unit: "PC_GDP",
        na_item: "B9",
        sector: "S13",
      };
    if (indicator.id === "arope")
      indicator.query = {
        provider: "Eurostat",
        dataset: "ilc_peps01n",
        geo: "ES",
        freq: "A",
        unit: "PC",
        age: "TOTAL",
        sex: "T",
      };
    if (indicator.id === "gini")
      indicator.query = {
        provider: "Eurostat",
        dataset: "ilc_di12",
        geo: "ES",
        freq: "A",
        age: "TOTAL",
        statinfo: "GINI_HND",
      };
    let observations = await adapter(indicator);
    if (indicator.id === 'pib-real') {
      const q = await fetch('https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/namq_10_gdp?geo=ES&na_item=B1GQ&unit=CLV_I15&freq=Q&sinceTimePeriod=2000').then((r) => r.json());
      const ti = q.dimension?.time?.category?.index || {};
      const values = q.value || {};
      const levels = Object.entries(ti).map(([period, index]) => ({ period, value: Number(Array.isArray(values) ? values[index] : values[String(index)]) })).filter((x) => String(x.period).includes('-Q') && Number.isFinite(x.value));
      const latest = levels.filter((x) => x.period.startsWith(String(new Date().getUTCFullYear()))).sort((a, b) => a.period.localeCompare(b.period)).at(-1);
      if (latest) {
        const year = latest.period.slice(0, 4); const quarter = Number(latest.period.slice(-1));
        const cur = levels.filter((x) => x.period.startsWith(year) && Number(x.period.slice(-1)) <= quarter);
        const prev = levels.filter((x) => x.period.startsWith(String(Number(year) - 1)) && Number(x.period.slice(-1)) <= quarter);
        if (cur.length && cur.length === prev.length) {
          const avg = (xs) => xs.reduce((sum, x) => sum + x.value, 0) / xs.length;
          observations = observations.concat({ period: `${year} T1–T${quarter} acumulado`, value: (avg(cur) / avg(prev) - 1) * 100, publishedAt: new Date().toISOString().slice(0, 10), provisional: false });
        }
      }
    }
    checked.push({
      id: indicator.id,
      status: observations.length ? "dato disponible" : "sin dato nuevo",
    });
    if (observations.length) incoming[indicator.id] = observations;
  } catch (error) {
    errors.push({
      id: indicator.id,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
const merged = mergeIndicatorDataset(dataset, incoming);
await fs.writeFile(DATA, JSON.stringify(merged, null, 2) + "\n");
if (errors.length) console.warn(JSON.stringify({ checked, errors }, null, 2));
console.log(
  JSON.stringify(
    {
      checked,
      updated: Object.keys(incoming),
      errors: errors.length,
      message:
        "Fuentes comprobadas; se publican solo datos nuevos verificables y se conserva el último dato válido ante errores",
    },
    null,
    2,
  ),
);
