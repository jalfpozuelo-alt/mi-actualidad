import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { unzipSync } from "node:zlib";

const DATA = "public/data/socioeconomic-indicators.json";
const urls = {
  c41: "https://www.seg-social.es/wps/wcm/connect/wss/08c2a41d-99fc-41dc-a94e-be48b8604114/C%2B4.1%2BIngresos%2Bhca%2Bpor%2Br%C3%BAbricas%2Bec%2B%282025P%29.xlsx?CACHEID=ROOTWORKSPACE.Z18_2G50H38209D640QTQ57OVB2000-08c2a41d-99fc-41dc-a94e-be48b8604114-pJZXUxZ&CONVERT_TO=linktext&MOD=AJPERES",
  c42: "https://www.seg-social.es/wps/wcm/connect/wss/9ae10769-8acb-485f-b9b9-a395ffab4740/C%2B4.2%2BIngresos%2Bhca%2Bpor%2Br%C3%BAbricas%2Bec%2B%282025P%29.xlsx?CACHEID=ROOTWORKSPACE.Z18_2G50H38209D640QTQ57OVB2000-9ae10769-8acb-485f-b9b9-a395ffab4740-pJZXURI&CONVERT_TO=linktext&MOD=AJPERES",
  c43: "https://www.seg-social.es/wps/wcm/connect/wss/70bcf3f3-bc51-4433-a413-efe320752ed3/C%2B4.3%2BIngresos%2Bhca%2Bpor%2Br%C3%BAbricas%2Bec%2B%282025P%29.xlsx?CACHEID=ROOTWORKSPACE.Z18_2G50H38209D640QTQ57OVB2000-70bcf3f3-bc51-4433-a413-efe320752ed3-pJZXUHd&CONVERT_TO=linktext&MOD=AJPERES",
  c44: "https://www.seg-social.es/wps/wcm/connect/wss/88553ac7-ade2-43d4-9b22-a9175cf95096/C%2B4.4%2BIngresos%2Bhca%2Bpor%2Br%C3%BAbricas%2Bec%2B%282025P%29.xlsx?CACHEID=ROOTWORKSPACE.Z18_2G50H38209D640QTQ57OVB2000-88553ac7-ade2-43d4-9b22-a9175cf95096-pJZXV3r&CONVERT_TO=linktext&MOD=AJPERES",
  c101: "https://www.seg-social.es/wps/wcm/connect/wss/2362b6dc-1635-4efb-95b3-582cfecf118d/C%2B10.1%2BGastos%2Bhca%2Bpor%2Br%C3%BAbricas%2B%282025P%29.xlsx?CACHEID=ROOTWORKSPACE.Z18_81D21J401P5L40QTIT61G41000-2362b6dc-1635-4efb-95b3-582cfecf118d-pJZXUUt&CONVERT_TO=linktext&MOD=AJPERES",
  c102: "https://www.seg-social.es/wps/wcm/connect/wss/c24a13e9-6232-467a-80d2-676082248980/C%2B10.2%2BGastos%2Bhca%2Bpor%2Br%C3%BAbricas%2B%282025P%29.xlsx?CACHEID=ROOTWORKSPACE.Z18_81D21J401P5L40QTIT61G41000-c24a13e9-6232-467a-80d2-676082248980-pJZXV6H&CONVERT_TO=linktext&MOD=AJPERES",
  c103: "https://www.seg-social.es/wps/wcm/connect/wss/36cc8e96-be4d-4e82-a3d7-be190ca5eb0d/C%2B10.3%2BGastos%2Bhca%2Bpor%2Br%C3%BAbricas%2B%282025P%29.xlsx?CACHEID=ROOTWORKSPACE.Z18_81D21J401P5L40QTIT61G41000-36cc8e96-be4d-4e82-a3d7-be190ca5eb0d-pJZXUu2&CONVERT_TO=linktext&MOD=AJPERES",
  c104: "https://www.seg-social.es/wps/wcm/connect/wss/cffa2490-c407-4dbe-bc19-7c440a6e44c9/C%2B10.4%2BGastos%2Bhca%2Bpor%2Br%C3%BAbricas%2B%282025P%29.xlsx?CACHEID=ROOTWORKSPACE.Z18_81D21J401P5L40QTIT61G41000-cffa2490-c407-4dbe-bc19-7c440a6e44c9-pJZXUnn&CONVERT_TO=linktext&MOD=AJPERES",
};
const tmp = "tmp-financial-history";
await fs.mkdir(tmp, { recursive: true });
for (const [name, url] of Object.entries(urls)) execFileSync("powershell", ["-NoProfile", "-Command", `Invoke-WebRequest -Uri '${url}' -OutFile '${tmp}/${name}.xlsx'`]);
function parse(file) {
  const xml = execFileSync("python", ["-c", `import zipfile; z=zipfile.ZipFile(r'${file}'); open(r'${file}.ss','wb').write(z.read('xl/sharedStrings.xml')); open(r'${file}.sh','wb').write(z.read('xl/worksheets/sheet1.xml'))`]);
  const out = execFileSync("python", ["-c", `import xml.etree.ElementTree as E; ns={'m':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}; ss=E.parse(r'${file}.ss').getroot(); s=[''.join(t.text or '' for t in si.iter('{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t')) for si in ss]; root=E.parse(r'${file}.sh').getroot(); rows=[]\nfor row in root.findall('.//m:row',ns):\n v=[]\n for c in row.findall('m:c',ns):\n  x=c.find('m:v',ns); val=x.text if x is not None else ''\n  if c.attrib.get('t')=='s' and val: val=s[int(val)]\n  v.append(val)\n rows.append(v)\nprint(repr(rows))`], { encoding: "utf8" });
  return JSON.parse(out.trim().replaceAll("'", '"').replaceAll("None", 'null'));
}
const read = (key) => parse(`${tmp}/${key}.xlsx`);
function extract(rows, label) { const header = rows.find((r) => r.length > 3 && r.slice(1).filter((x) => /LIQUIDACI/i.test(String(x))).length >= 2); if (!header) throw new Error("No se encontró cabecera de liquidación"); const row = rows.find((r) => String(r[0] || "").trim().toLowerCase() === label); if (!row) throw new Error(`No se encontró ${label}`); const out = {}; header.slice(1).forEach((cell, i) => { if (!/LIQUIDACI/i.test(String(cell))) return; const year = String(cell).match(/(19|20)\d{2}/)?.[0]; const value = Number(row[i + 1]) / 1000; if (year && Number.isFinite(value) && out[year] === undefined) out[year] = value; }); return out; }
const incomeTables = ["c41", "c42", "c43", "c44"].map(read);
const expenseTables = ["c101", "c102", "c103", "c104"].map(read);
const merge = (tables, label) => Object.assign({}, ...tables.map((rows) => extract(rows, label)));
const cot = merge(incomeTables, "cotizaciones sociales");
const transfer = merge(incomeTables, "transferencias corrientes");
const income = merge(incomeTables, "operaciones no financieras");
const expense = merge(expenseTables, "operaciones no financieras");
const years = Object.keys(income).filter((y) => Number(y) >= 2000 && cot[y] && expense[y]);
const observations = years.map((year) => ({ period: year, value: (income[year] - transfer[year]) - expense[year], income: income[year], expenses: expense[year], contributions: cot[year], transfers: transfer[year], autonomyPct: (income[year] - transfer[year]) / expense[year] * 100, dependencePct: transfer[year] / income[year] * 100, contributionCoveragePct: cot[year] / expense[year] * 100, provisional: year === "2025", officialPublishedAt: year === "2025" ? "2026-01-02" : `${Number(year) + 1}-01-01`, source: "Seguridad Social · C4.1-C4.4/C10.1-C10.4" }));
const data = JSON.parse(await fs.readFile(DATA, "utf8"));
const indicator = data.indicators.find((x) => x.id === "equilibrio-financiero-seguridad-social");
const current = indicator.observations.find((x) => /2026/.test(x.period));
if (current) observations.push(current);
indicator.observations = observations;
indicator.historicalCoverage = { first: observations[0].period, last: observations.at(-1).period, observations: observations.length, source: "Seguridad Social · C4.1-C4.4/C10.1-C10.4" };
await fs.writeFile(DATA, JSON.stringify(data, null, 2) + "\n");
console.log(`Recuperados ${observations.length} ejercicios: ${observations[0].period}-${observations.at(-1).period}`);
