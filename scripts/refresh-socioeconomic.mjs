import fs from "node:fs/promises";
import { inflateRawSync } from "node:zlib";
import { PDFParse } from "pdf-parse";
import { mergeIndicatorDataset } from "./indicator-history.mjs";
import { mergeFinancialAnnualObservations } from "./financial-autonomy-adapter.mjs";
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
  const indexUrl = "https://www.sepe.es/HomeSepe/que-es-el-sepe/estadisticas/datos-avance/paro.html";
  const index = await fetch(indexUrl, { headers: { "user-agent": "Mozilla/5.0" } });
  if (!index.ok) throw new Error(`SEPE: índice HTTP ${index.status}`);
  const html = await index.text();
  const hrefs = [...html.matchAll(/href=["']([^"']+evolparo\.pdf)["']/gi)].map((m) => new URL(m[1], indexUrl).href);
  const pdfUrl = hrefs[0];
  if (!pdfUrl) throw new Error("SEPE: no se encontró el PDF nacional en el índice oficial");
  const pdf = await fetch(pdfUrl, { headers: { "user-agent": "Mozilla/5.0" } });
  if (!pdf.ok) throw new Error(`SEPE: PDF HTTP ${pdf.status}`);
  const parser = new PDFParse({ data: Buffer.from(await pdf.arrayBuffer()) });
  const text = (await parser.getText()).text.replace(/\s+/g, " ");
  await parser.destroy();
  const years = [...text.matchAll(/AÑO\s+(20\d{2})/gi)].map((m) => Number(m[1]));
  const latestYear = Math.max(...years);
  if (!Number.isFinite(latestYear)) throw new Error("SEPE: el PDF no contiene años identificables");
  const months = "ENERO|FEBRERO|MARZO|ABRIL|MAYO|JUNIO|JULIO|AGOSTO|SEPTIEMBRE|OCTUBRE|NOVIEMBRE|DICIEMBRE";
  const rowPattern = new RegExp(`(${months})\\s+([\\d.]+)\\s+[-\\d,]+\\s+[-\\d,]+\\s+([\\d.]+)`, "gi");
  let latest = null;
  for (const match of text.matchAll(rowPattern)) latest = { month: match[1], value: Number(match[3].replace(/\./g, "")) };
  if (!latest || !Number.isFinite(latest.value)) throw new Error("SEPE: no se encontró el último total nacional en el PDF");
  const monthNumber = { ENERO: "01", FEBRERO: "02", MARZO: "03", ABRIL: "04", MAYO: "05", JUNIO: "06", JULIO: "07", AGOSTO: "08", SEPTIEMBRE: "09", OCTUBRE: "10", NOVIEMBRE: "11", DICIEMBRE: "12" }[latest.month.toUpperCase()];
  return [{ period: `${latest.month[0]}${latest.month.slice(1).toLowerCase()} de ${latestYear}`, value: latest.value, publishedAt: new Date().toISOString().slice(0, 10), officialPublishedAt: new Date().toISOString().slice(0, 10), provisional: false, sourceUrl: pdfUrl }];
}
function zipEntry(buffer, filename) {
  const bytes = new Uint8Array(buffer);
  for (let offset = 0; offset < bytes.length - 30; offset += 1) {
    if (bytes[offset] !== 0x50 || bytes[offset + 1] !== 0x4b || bytes[offset + 2] !== 3 || bytes[offset + 3] !== 4) continue;
    const view = new DataView(buffer, offset);
    const method = view.getUint16(8, true);
    const compressedSize = view.getUint32(18, true);
    const nameSize = view.getUint16(26, true);
    const extraSize = view.getUint16(28, true);
    const name = new TextDecoder().decode(bytes.slice(offset + 30, offset + 30 + nameSize));
    if (name !== filename) continue;
    const start = offset + 30 + nameSize + extraSize;
    const payload = bytes.slice(start, start + compressedSize);
    return method === 8 ? inflateRawSync(payload) : payload;
  }
  throw new Error(`Seguridad Social: no se encontró ${filename} en el XLSX`);
}
function decodeXmlText(value) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (_, code) => String.fromCodePoint(code[0].toLowerCase() === "x" ? Number.parseInt(code.slice(1), 16) : Number(code)));
}
function parseAffiliationXlsx(buffer) {
  const sharedXml = new TextDecoder().decode(zipEntry(buffer, "xl/sharedStrings.xml"));
  const strings = [...sharedXml.matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map((m) =>
    decodeXmlText([...m[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join("")),
  );
  const sheet = new TextDecoder().decode(zipEntry(buffer, "xl/worksheets/sheet1.xml"));
  const rows = [];
  for (const row of sheet.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = {};
    for (const cell of row[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const attributes = cell[1];
      const reference = attributes.match(/\br="([A-Z]+)\d+"/i);
      if (!reference) continue;
      const rawValue = cell[2].match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/)?.[1] ?? "";
      let value = decodeXmlText(rawValue);
      const type = attributes.match(/\bt="([^\"]+)"/i)?.[1];
      if (type === "s" && value !== "") value = strings[Number(value)] ?? "";
      cells[reference[1].toUpperCase()] = value;
    }
    if (cells.A && cells.N && Number.isFinite(Number(cells.N))) rows.push({ period: cells.A.replace(/\s+/g, " ").trim(), value: Number(cells.N) });
  }
  if (rows.length < 12) throw new Error(`Seguridad Social: XLSX inválido (${rows.length} observaciones)`);
  return rows;
}
async function fetchAffiliationHistory() {
  const indexUrl = "https://www.seg-social.es/wps/portal/wss/internet/EstadisticasPresupuestosEstudios/Estadisticas/EST8/EST10/EST290/EST291";
  const index = await fetch(indexUrl, { headers: { "user-agent": "Mozilla/5.0" } });
  if (!index.ok) throw new Error(`Seguridad Social: índice XLSX HTTP ${index.status}`);
  const html = await index.text();
  const links = [...html.matchAll(/href=["']([^"']+\.xlsx[^"']*)["']/gi)].map((m) => new URL(decodeURIComponent(m[1].replace(/&amp;/g, "&")), indexUrl).href);
  const preferred = links.find((url) => /serie.{0,80}afiliaci[oó]n|afiliaci[oó]n.{0,80}serie/i.test(url)) || "https://www.seg-social.es/wps/wcm/connect/wss/5ccf558a-868f-48b3-b832-04fe9f524960/19_Serie+afiliaci%C3%B3n+media+por+reg%C3%ADmenes+%28Total+Sistema%29.xlsx?MOD=AJPERES";
  const response = await fetch(preferred, { headers: { "user-agent": "Mozilla/5.0" } });
  if (!response.ok) throw new Error(`Seguridad Social: XLSX HTTP ${response.status}`);
  return { rows: parseAffiliationXlsx(await response.arrayBuffer()), sourceUrl: preferred };
}
function completeAffiliationHistory(rows) {
  if (!Array.isArray(rows) || rows.length < 311) return false;
  const periods = rows.map((row) => row.period);
  return periods[0] === "Enero 2001" && new Set(periods).size === periods.length;
}
async function fetchSeguridadSocial(indicator) {
  const index = await fetch(
    "https://revista.seg-social.es/estadisticas",
    { headers: { "user-agent": "Mozilla/5.0" } },
  );
  if (!index.ok) throw new Error("Seguridad Social: índice no disponible");
  const indexText = await index.text();
  const links = [...indexText.matchAll(/href=["']([^"']*afiliaci[^"']*20\d{2})["']/gi)]
    .map((match) => decodeURIComponent(match[1].replace(/&amp;/g, "&")));
  const months = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
  const articleUrl = links.filter((url) => /afiliaci[oó]n-(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)-20\d{2}/i.test(url)).sort((a, b) => {
    const key = (url) => { const m = url.match(/afiliaci[oó]n-([a-záéíóú]+)-(20\d{2})/i); return m ? Number(m[2]) * 100 + (months[m[1].toLowerCase()] || 0) : 0; };
    return key(b) - key(a);
  })[0];
  if (!articleUrl) throw new Error("Seguridad Social: no se encontró la última publicación de afiliación");
  const response = await fetch(articleUrl, { headers: { "user-agent": "Mozilla/5.0" } });
  if (!response.ok) throw new Error("Seguridad Social: publicación no disponible");
  const html = await response.text();
  const text = html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
  const match = text.match(/descuenta la estacionalidad[\s\S]{0,260}?([\d.]+)\s+afiliados/i) || text.match(/(?:media de afiliados|afiliaci[oó]n media)[\s\S]{0,120}?([\d.]+)\s+(?:ocupados|afiliados)/i);
  if (!match) throw new Error("Seguridad Social: no se encontró la magnitud desestacionalizada");
  const value = Number(match[1].replace(/\./g, ""));
  if (!Number.isFinite(value)) throw new Error("Seguridad Social: valor no numérico");
  const published = text.match(/(\d{2})\/(\d{2})\/(20\d{2})/);
  const publishedAt = published ? `${published[3]}-${published[2]}-${published[1]}` : new Date().toISOString().slice(0, 10);
  const period = articleUrl.match(/afiliaci[oó]n-([^?]+)-20(\d{2})/i);
  const history = await fetchAffiliationHistory();
  const incoming = [{ period: period ? `${period[1]} de 20${period[2]}` : indicator.period, value, publishedAt, officialPublishedAt: publishedAt, provisional: false }];
  if (completeAffiliationHistory(history.rows)) {
    incoming.originalObservations = history.rows;
    incoming.historicalSourceUrl = history.sourceUrl;
  } else if (completeAffiliationHistory(indicator.originalObservations)) {
    incoming.originalObservations = indicator.originalObservations;
    incoming.historicalSourceUrl = indicator.historicalSourceUrl;
  } else {
    throw new Error(`Seguridad Social: histórico incompleto (${history.rows.length} observaciones)`);
  }
  return incoming;
}
async function fetchFinancialAutonomy(indicator) {
  const response = await fetch(indicator.sourceUrl, { headers: { "user-agent": "Mozilla/5.0" } });
  if (!response.ok) throw new Error(`Seguridad Social: ejecución HTTP ${response.status}`);
  const text = (await response.text()).replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
  const number = (pattern, label) => {
    const match = text.match(pattern);
    if (!match) throw new Error(`Seguridad Social: no se encontró ${label}`);
    const value = Number(match[1].replace(/\./g, "").replace(",", "."));
    if (!Number.isFinite(value)) throw new Error(`Seguridad Social: ${label} no numérico`);
    return value;
  };
  const income = number(/(?:ingresos no financieros|derechos reconocidos por operaciones no financieras)[^\d]{0,120}([\d.]+(?:,\d+)?)/i, "ingresos");
  const expenses = number(/(?:gastos no financieros|obligaciones reconocidas)[^\d]{0,120}([\d.]+(?:,\d+)?)/i, "gastos");
  const contributions = number(/cotizaciones sociales[\s\S]{0,180}?ascienden a\s+([\d.]+)\s+millones/i, "cotizaciones");
  const transfers = number(/(?:transferencias del Estado|transferencias procedentes del Estado y sus Organismos Aut[oó]nomos)[^\d]{0,180}([\d.]+(?:,\d+)?)/i, "transferencias");
  const published = text.match(/(\d{2})\/(\d{2})\/(20\d{2})/);
  const publishedAt = published ? `${published[3]}-${published[2]}-${published[1]}` : new Date().toISOString().slice(0, 10);
  const period = text.match(/a\s+\d{1,2}\s+de\s+([A-Za-zÃÃ‰ÃÃ“ÃšÃ¡Ã©Ã­Ã³Ãº]+)\s+de\s+(20\d{2})/i);
  const periodLabel = period ? `Enero–${period[1].toLowerCase()} ${period[2]}` : indicator.period;
  const ownIncome = income - transfers;
  const current = { period: periodLabel, value: income - expenses, income, expenses, contributions, transfers,
    autonomyPct: ownIncome / expenses * 100, dependencePct: transfers / income * 100,
    contributionCoveragePct: contributions / expenses * 100, publishedAt, officialPublishedAt: publishedAt, provisional: true };
  // Annual rows already recovered from the official C4/C10 files are carried
  // through the same adapter; a future annual source row with the same period
  // replaces the provisional one instead of creating a duplicate.
  const annual = mergeFinancialAnnualObservations(indicator.observations, []).filter((row) => /^\d{4}$/.test(String(row.period)));
  return [...annual, current];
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
  const match = indicator.id === "smi"
    ? (text.match(/(?:cuant[ií]a|salario m[ií]nimo)[\s\S]{0,600}?17\s*\.??\s*094\s*euros/i) || text.match(/salario m[ií]nimo[\s\S]{0,500}?([\d.]+)\s*euros/i))
    : text.match(rule.pattern);
  if (!match)
    throw new Error(`${rule.label}: no hay dato publicado identificable`);
  let value = indicator.id === "smi" && !match[1]
    ? 17094 / 14
    : parseLocalizedNumber(match[1]);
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
async function fetchPensionistas(indicator) {
  const indexUrl = "https://www.seg-social.es/wps/portal/wss/internet/EstadisticasPresupuestosEstudios/Estadisticas/est23/26bce586-014b-4c4e-9484-009cee21e271";
  const index = await fetch(indexUrl, { headers: { "user-agent": "Mozilla/5.0" } });
  if (!index.ok) throw new Error(`Seguridad Social: índice pensionistas HTTP ${index.status}`);
  const html = await index.text();
  const href = [...html.matchAll(/href=["']([^"']*PTAS20\d{4}\.pdf[^"']*)["']/gi)].map((m) => new URL(m[1].replace(/&amp;/g, "&"), indexUrl).href).at(-1);
  if (!href) throw new Error("Seguridad Social: no se encontró el PDF de pensionistas");
  const response = await fetch(href, { headers: { "user-agent": "Mozilla/5.0" } });
  if (!response.ok) throw new Error(`Seguridad Social: PDF pensionistas HTTP ${response.status}`);
  const parser = new PDFParse({ data: Buffer.from(await response.arrayBuffer()) });
  const text = (await parser.getText()).text.replace(/\s+/g, " ");
  await parser.destroy();
  const match = text.match(/N[uú]mero de pensionistas\s+([\d.]+)/i);
  const period = text.match(/PENSIONISTAS EN ALTA A 1 DE ([A-ZÁÉÍÓÚ]+) DE (20\d{2})/i);
  if (!match || !period) throw new Error("Seguridad Social: PDF de pensionistas sin total o periodo");
  return [{ period: `Pensionistas en alta a 1 de ${period[1].toLowerCase()} de ${period[2]}`, value: Number(match[1].replace(/\./g, "")), publishedAt: new Date().toISOString().slice(0, 10), officialPublishedAt: new Date().toISOString().slice(0, 10), provisional: false, sourceUrl: href }];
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
  const table = await fetch("https://servicios.ine.es/wstempus/js/ES/DATOS_TABLA/76134");
  if (!table.ok) throw new Error(`INE IPC tabla 76134 no disponible (${table.status})`);
  const series = await table.json();
  const annualSeries = series.find((item) => /Nacional\. Índice general\. Variación anual/i.test(item.Nombre || ""));
  if (annualSeries?.Data?.length) {
    const months = ["", "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    const dateOf = (item) => { if (item.Fecha == null && item.fecha == null) return null; const date = new Date(item.Fecha || item.fecha); return Number.isNaN(date.getTime()) ? null : new Date(date.getTime() + 86400000).toISOString().slice(0, 10); };
    const publicationDateFor = (item) => {
      const date = dateOf(item);
      if (!date) return null;
      const periodMonth = Number(item.FK_Periodo);
      const publicationMonth = Number(date.slice(5, 7));
      const publicationYear = Number(date.slice(0, 4));
      return publicationYear > Number(item.Anyo) || (publicationYear === Number(item.Anyo) && publicationMonth >= periodMonth) ? date : null;
    };
    const lastCompleteYear = new Date().getUTCFullYear() - 1;
    const rows = annualSeries.Data
      .filter((item) => Number(item.FK_Periodo) === 12)
      .map((item) => ({ period: String(item.Anyo), value: Number(item.Valor), publishedAt: publicationDateFor(item), officialPublishedAt: publicationDateFor(item), provisional: false, sourceUrl: "https://servicios.ine.es/wstempus/js/ES/DATOS_TABLA/76134" }))
      .filter((row) => /^\d{4}$/.test(row.period) && Number(row.period) <= lastCompleteYear && Number.isFinite(row.value))
      .sort((a, b) => Number(a.period) - Number(b.period));
    const latest = [...annualSeries.Data].sort((a, b) => Number(a.Anyo) - Number(b.Anyo) || Number(a.FK_Periodo) - Number(b.FK_Periodo)).at(-1);
    if (latest) rows.push({ period: `${months[latest.FK_Periodo] || "mes"} de ${latest.Anyo}`, value: Number(latest.Valor), publishedAt: publicationDateFor(latest), officialPublishedAt: publicationDateFor(latest), provisional: false, sourceUrl: "https://servicios.ine.es/wstempus/js/ES/DATOS_TABLA/76134" });
    return rows;
  }
  // Discover the latest definitive INE release instead of relying on a fixed month.
  const indexResponse = await fetch("https://www.ine.es/dyngs/Prensa/notasPrensa.htm?cid=1254736176802");
  if (!indexResponse.ok) throw new Error(`INE IPC índice no disponible (${indexResponse.status})`);
  const indexHtml = await indexResponse.text();
  const releases = [...indexHtml.matchAll(/href=["']([^"']*IPC\d{4}\.htm[^"']*)["']/gi)].map((m) => new URL(m[1], "https://www.ine.es").href);
  const releaseUrl = [...new Set(releases)].sort().at(-1);
  if (releaseUrl) {
    const release = await fetch(releaseUrl);
    if (!release.ok) throw new Error(`INE IPC nota no disponible (${release.status})`);
    const text = (await release.text()).replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
    const match = text.match(/tasa de variaci[oó]n anual del IPC[\s\S]{0,180}?se situ[oó] en el\s*([\d.,]+)%/i);
    const title = releaseUrl.match(/IPC(\d{2})(\d{2})\.htm/i);
    if (match && title) {
      const month = Number(title[1]); const year = `20${title[2]}`;
      const names = ["", "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
      return [{ period: `${names[month]} de ${year}`, value: parseLocalizedNumber(match[1]), publishedAt: new Date().toISOString().slice(0, 10), officialPublishedAt: new Date().toISOString().slice(0, 10), provisional: false, sourceUrl: releaseUrl }];
    }
  }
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
// Generic release rules are fallbacks only. Specific statistical adapters below
// must always win, so keep this spread before the explicit mappings.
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
  ...Object.fromEntries(
    Object.keys(PAGE_RULES).map((id) => [id, fetchReleaseValue]),
  ),
  "pib-tasa-interanual": fetchIneSeries,
  "pib-real": fetchRealGdpAnnual,
  "ipc-general": fetchIpcAnnual,
  "paro-registrado": fetchSepe,
  afiliacion: fetchSeguridadSocial,
  "pensionistas-total": fetchPensionistas,
  "equilibrio-financiero-seguridad-social": fetchFinancialAutonomy,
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
    if (indicator.id === "afiliacion" && observations.originalObservations) {
      indicator.originalObservations = observations.originalObservations;
      indicator.historicalSourceUrl = observations.historicalSourceUrl;
      observations = [...observations];
      delete observations.originalObservations;
      delete observations.historicalSourceUrl;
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
for (const id of ["paro-registrado", "afiliacion"]) {
  const latest = incoming[id]?.at(-1);
  const item = merged.indicators.find((indicator) => indicator.id === id);
  if (latest && item) {
    item.value = latest.value;
    item.period = latest.period;
    item.publishedAt = latest.publishedAt;
    if (latest.sourceUrl) item.sourceUrl = latest.sourceUrl;
  }
}
for (const id of ["pib-real", "pib-tasa-interanual"]) {
  const accumulated = incoming[id]?.filter((row) => String(row.period).includes("acumulado")).at(-1);
  const item = merged.indicators.find((indicator) => indicator.id === id);
  if (accumulated && item) {
    item.value = accumulated.value;
    item.period = accumulated.period;
    item.publishedAt = accumulated.publishedAt;
  }
}
const ipc = merged.indicators.find((indicator) => indicator.id === "ipc-general");
if (ipc) {
  const annual = (ipc.observations || []).filter((row) => /^\d{4}$/.test(String(row.period)));
  if (annual.length) {
    ipc.historicalCoverage = {
      ...(ipc.historicalCoverage || {}),
      first: String(annual[0].period),
      last: String(annual.at(-1).period),
      observations: annual.length,
    };
  }
}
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
