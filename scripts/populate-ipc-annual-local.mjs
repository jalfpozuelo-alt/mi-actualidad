import fs from "node:fs/promises";
const table = await (await fetch("https://servicios.ine.es/wstempus/js/ES/DATOS_TABLA/76134")).json();
const series = table.find((item) => /Nacional\. Índice general\. Variación anual/i.test(item.Nombre || ""));
if (!series) throw new Error("No se encontró la serie anual nacional del IPC");
const dateOf = (item) => item.Fecha == null ? null : new Date(new Date(item.Fecha).getTime() + 86400000).toISOString().slice(0, 10);
const rows = series.Data.filter((item) => item.FK_Periodo === 12 && item.Anyo >= 1962 && item.Anyo <= 2025).map((item) => ({ period: String(item.Anyo), value: Number(item.Valor), publishedAt: dateOf(item), officialPublishedAt: dateOf(item), provisional: false, source: "INE · tabla 76134", sourceUrl: "https://servicios.ine.es/wstempus/js/ES/DATOS_TABLA/76134" })).sort((a, b) => Number(a.period) - Number(b.period));
if (rows.length !== 64) throw new Error(`Se esperaban 64 diciembres y se obtuvieron ${rows.length}`);
const data = JSON.parse(await fs.readFile("public/data/socioeconomic-indicators.json", "utf8"));
const indicator = data.indicators.find((item) => item.id === "ipc-general");
const latest = indicator.observations.find((item) => /2026/.test(String(item.period))) || indicator.observations.at(-1);
indicator.observations = [...rows, latest].filter(Boolean);
if (latest) { indicator.value = latest.value; indicator.period = latest.period; indicator.publishedAt = latest.publishedAt; indicator.officialPublishedAt = latest.officialPublishedAt; indicator.sourceUrl = "https://servicios.ine.es/wstempus/js/ES/DATOS_TABLA/76134"; }
indicator.historicalCoverage = { first: "1962", last: "2025", observations: 64, source: "INE · tabla 76134 · diciembre de cada año" };
await fs.writeFile("public/data/socioeconomic-indicators.json", JSON.stringify(data, null, 2) + "\n");
console.log(rows.map((row) => `${row.period}: ${row.value}`).join("\n"));
