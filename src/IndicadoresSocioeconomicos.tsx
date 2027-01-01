import { useEffect, useMemo, useRef, useState } from "react";
import * as echarts from "echarts";
type Observation = {
  period: string;
  value: number;
  publishedAt?: string;
  officialPublishedAt?: string;
  provisional?: boolean;
  ingestedAt?: string;
  provisional?: boolean;
  monthlyChange?: number | null;
  monthlyChangePct?: number | null;
  yearlyChange?: number | null;
  yearlyChangePct?: number | null;
  series?: string;
};
type Schedule = {
  nextReference: string;
  nextWindow: string;
  scheduleNote: string;
};
type Indicator = {
  id: string;
  group: string;
  name: string;
  unit: string;
  frequency: string;
  value: number | null;
  previousValue: number | null;
  status: string;
  period?: string;
  publishedAt?: string;
  officialPublishedAt?: string;
  ingestedAt?: string;
  observations?: Observation[];
  initialValue?: number | null;
  initialPeriod?: string;
  initialPublishedAt?: string;
  schedule?: Schedule;
  description?: string;
  interpretation?: string;
  originalObservations?: Observation[];
  comparison?: { period: string; ipc: number; pensionRevaluation: number; provisional?: boolean }[];
  historicalCoverage?: {
    first: string;
    last: string;
    observations: number;
    series: string;
  };
  sourceName: string;
  sourceUrl: string;
  qualityStatus?: "verified" | "pending" | "stale" | "unavailable";
  qualityMessage?: string;
  lastAttemptAt?: string;
  lastVerifiedAt?: string;
};
type Dataset = {
  snapshotDate: string;
  referenceLabel: string;
  indicators: Indicator[];
};
const esNumber = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });
function formatNumber(value: number) {
  return esNumber.format(value);
}
function formatDate(value: string) {
  const parts = value.split("-");
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return value;
}
function publicationLabel(i: Indicator) {
  const periodMatch = String(i.period || '').match(/(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre) de (\d{4})/i);
  const months = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const periodKey = periodMatch ? `${periodMatch[2]}-${String(months.indexOf(periodMatch[1].toLowerCase()) + 1).padStart(2, '0')}` : null;
  const validPublication = i.officialPublishedAt && (!periodKey || i.officialPublishedAt.slice(0, 7) >= periodKey);
  return validPublication
    ? `${i.provisional ? 'Publicado como indicador adelantado: ' : 'Publicado: '}${formatDate(i.officialPublishedAt)}`
    : "Fecha oficial de publicación no disponible";
}
function financialLatest(i: Indicator) {
  return i.observations?.find((o) => /2026/.test(String(o.period))) || i.observations?.[i.observations.length - 1];
}
function displayedIndicator(i: Indicator) {
  if (i.id === "equilibrio-financiero-seguridad-social") {
    const row = financialLatest(i) as (Observation & { autonomyPct?: number }) | undefined;
    return { value: row?.autonomyPct ?? null, period: row?.period || i.period, unit: "%" };
  }
  const current = accumulatedGdp(i);
  return { ...current, unit: i.unit };
}
function dynamicInterpretation(i: Indicator, displayed = displayedIndicator(i)) {
  if (displayed.value == null || !displayed.period) {
    return i.interpretation || "Interpretación pendiente hasta disponer de un dato oficial.";
  }
  const value = formatNumber(displayed.value);
  const unit = displayed.unit || i.unit;
  const current = `${value} ${unit}`.trim();
  const period = displayed.period || i.period;
  switch (i.id) {
    case "equilibrio-financiero-seguridad-social":
      return `En ${period}, la autonomía financiera fue del ${current}. Se calcula como (ingresos no financieros menos transferencias estatales) dividido entre gastos no financieros. La dependencia estatal y la cobertura mediante cotizaciones son métricas relacionadas, pero distintas.`;
    case "paro-registrado":
      return `En ${period} hay ${current} personas registradas como paradas. Es una medida administrativa del desempleo registrado y no incluye a todas las personas sin trabajo.`;
    case "afiliacion":
      return `El dato de ${period} muestra ${current} personas afiliadas. Un aumento suele indicar más empleo registrado y cotización; una caída, menos altas.`;
    case "tasa-paro-epa":
      return `En ${period}, el ${current} de la población activa estaba en paro según la EPA. Un valor más bajo suele ser favorable, aunque no coincide necesariamente con el paro registrado.`;
    case "ipc-general":
      return `En ${period}, los precios fueron un ${current} más altos que un año antes. Una inflación más baja significa que suben más despacio, no que bajen.`;
    case "pib-real":
      return `El PIB real del periodo ${period} varió un ${current} frente al periodo comparable anterior. Mide la evolución de la producción descontando el efecto de los precios.`;
    default:
      return `El último dato disponible corresponde a ${period}: ${current}. Debe interpretarse junto con la definición, la frecuencia y la fuente oficial del indicador.`;
  }
}
const GRAPHABLE_IDS = new Set([
  "equilibrio-financiero-seguridad-social",
  "afiliacion",
  "tasa-paro-epa",
  "pib-tasa-interanual",
  "pib-real",
  "pib-real-per-capita",
  "inversion",
  "tasa-empleo",
  "tasa-temporalidad",
  "ipc-general",
  "ipc-pensiones-comparativa",
  "ipc-general",
  "coste-salarial-real",
  "vivienda",
  "deuda-publica",
  "arope",
  "deficit-publico",
  "salario-medio",
  "gini",
]);
function trendFor(_i: Indicator) {
  return { tone: "neutral", label: "" };
}
function changedInLatestUpdate(i: Indicator, snapshotDate: string) {
  const changedAt = (i as Indicator & { statisticalChangeAt?: string })
    .statisticalChangeAt;
  if (!changedAt) return false;
  const age = (Date.parse(snapshotDate) - Date.parse(changedAt)) / 86400000;
  return age >= 0 && age < 3;
}
function qualityState(i: Indicator): { key: "verified" | "pending" | "stale" | "unavailable"; label: string; icon: string } {
  if (i.qualityStatus) {
    const labels = { verified: "Actualizado y verificado", pending: "Pendiente de verificación", stale: "Dato desactualizado", unavailable: "Dato no disponible" };
    const icons = { verified: "✓", pending: "⚠", stale: "!", unavailable: "–" };
    return { key: i.qualityStatus, label: labels[i.qualityStatus], icon: icons[i.qualityStatus] };
  }
  if (i.value === null) return { key: "unavailable", label: "Dato no disponible", icon: "–" };
  if (i.status === "error" || i.status === "stale") return { key: "stale", label: "Dato desactualizado o con error", icon: "!" };
  // A publication date alone is not evidence that the stored observation is
  // the latest official one. Until the independent verifier records a real
  // qualityStatus/lastVerifiedAt result, keep the card amber rather than
  // creating a false green certification.
  return { key: "pending", label: "Pendiente de verificación", icon: "⚠" };
}
const ANNUAL_GRAPH_IDS = new Set([
  "ipc-general",
  "tasa-paro-epa",
  "pib-tasa-interanual",
  "pib-real",
  "pib-real-per-capita",
  "inversion",
  "tasa-empleo",
  "tasa-temporalidad",
]);
function accumulatedGdp(i: Indicator) {
  if (i.id !== "pib-tasa-interanual" && i.id !== "pib-real")
    return { value: i.value, period: i.period };
  const official = (i.observations || []).find(
    (o) => /acumulado$/i.test(String(o.period)) && !o.provisional,
  );
  if (official) return { value: official.value, period: official.period };
  const rows = (i.observations || [])
    .map((o) => {
      const m = String(o.period).match(/^(\d{4})\s*(?:T|-Q)([1-4])$/);
      return m
        ? {
            year: Number(m[1]),
            quarter: Number(m[2]),
            value: o.value,
            provisional: Boolean(o.provisional),
          }
        : null;
    })
    .filter(Boolean) as {
    year: number;
    quarter: number;
    value: number;
    provisional: boolean;
  }[];
  if (!rows.length) return { value: i.value, period: i.period };
  const latest = rows.reduce((a, b) =>
    a.year > b.year || (a.year === b.year && a.quarter > b.quarter) ? a : b,
  );
  const current = rows
    .filter((o) => o.year === latest.year && o.quarter <= latest.quarter)
    .map((o) =>
      o === latest && o.provisional && typeof i.previousValue === "number"
        ? { ...o, value: i.previousValue, provisional: false }
        : o,
    );
  if (!current.length) return { value: i.value, period: i.period };
  const value = current.reduce((sum, o) => sum + o.value, 0) / current.length;
  return { value, period: String(latest.year) + " T1–T" + latest.quarter };
}
function historyFor(i: Indicator): Observation[] {
  if (i.id === "afiliacion" && i.originalObservations?.length)
    return i.originalObservations;
  const observations = i.observations || [];
  if (!ANNUAL_GRAPH_IDS.has(i.id)) return observations;
  const annual = new Map<string, Observation>();
  for (const observation of observations) {
    if (/^\d{4}$/.test(String(observation.period)))
      annual.set(String(observation.period), observation);
  }
  return [...annual.values()].sort(
    (a, b) => Number(a.period) - Number(b.period),
  );
}
function annualAffiliation(observations: Observation[]): Observation[] {
  const grouped = new Map<string, Observation[]>();
  for (const o of observations) {
    const year = o.period.match(/(\d{4})$/)?.[1];
    if (year) grouped.set(year, [...(grouped.get(year) || []), o]);
  }
  return [...grouped.entries()].map(([period, rows]) => ({
    period,
    value: rows.reduce((sum, row) => sum + row.value, 0) / rows.length,
    provisional: rows.length < 12,
  }));
}
function PensionIpcComparison({ indicator }: { indicator: Indicator }) {
  const rows = [...(indicator.comparison || [])].sort((a, b) => Number(a.period) - Number(b.period));
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!host.current || !rows.length) return;
    const chart = echarts.init(host.current);
    const gov = rows.map(r => governmentFor(r.period));
    const split = (key: "ipc" | "pensionRevaluation", party: string) => rows.map((r, i) => gov[i] === party || gov[i - 1] === party ? r[key] : null);
    chart.setOption({ animation: false, tooltip: { trigger: "axis", formatter: (params: any) => { const items = Array.isArray(params) ? params : [params]; const idx = items[0]?.dataIndex ?? 0; const row = rows[idx]; const ipcColor = governmentFor(String(Number(row.period) - 1)) === "PP" ? "#1e5fae" : "#c73d4b"; const pensionColor = governmentFor(row.period) === "PP" ? "#1e5fae" : "#c73d4b"; return `${row.period}<br/><span style="color:${ipcColor}">IPC (${Number(row.period) - 1}): ${formatNumber(row.ipc)}%</span><br/><span style="color:${pensionColor}">Pensiones: ${formatNumber(row.pensionRevaluation)}%</span>`; } }, xAxis: { type: "category", data: rows.map(r => r.period) }, yAxis: { type: "value", axisLabel: { formatter: "{value}%" } }, series: [
      { name: "IPC", type: "line", data: split("ipc", "PP"), symbol: "circle", lineStyle: { color: "#1e5fae", width: 3 }, itemStyle: { color: "#1e5fae" } },
      { name: "IPC", type: "line", data: split("ipc", "PSOE"), symbol: "circle", lineStyle: { color: "#c73d4b", width: 3 }, itemStyle: { color: "#c73d4b" } },
      { name: "Pensiones", type: "line", data: split("pensionRevaluation", "PP"), symbol: "rect", lineStyle: { color: "#1e5fae", width: 3 }, itemStyle: { color: "#1e5fae" } },
      { name: "Pensiones", type: "line", data: split("pensionRevaluation", "PSOE"), symbol: "rect", lineStyle: { color: "#c73d4b", width: 3 }, itemStyle: { color: "#c73d4b" } },
    ] });
    chart.setOption({ tooltip: { position: (_p: any, _q: any, _d: any, _r: any, size: any) => [0, Math.max(0, -size.contentSize[1] - 12)], backgroundColor: "#fff8e8", borderColor: "#e4d3ad", borderWidth: 1, textStyle: { color: "#24362f", fontWeight: "bold" } } });
    const resize = () => chart.resize(); window.addEventListener("resize", resize);
    return () => { window.removeEventListener("resize", resize); chart.dispose(); };
  }, [rows]);
  return <div ref={host} style={{ width: "100%", height: 360 }} />;
}

function AffiliationDetail({ indicator }: { indicator: Indicator }) {
  const rows = indicator.originalObservations || [];
  const annual = annualAffiliation(rows);
  const latest = rows[rows.length - 1];
  const [showData, setShowData] = useState(false);
  return (
    <div
      className="affiliationDetail"
      aria-label="Ficha detallada de afiliación"
    >
      <p>
        <strong>Serie histórica:</strong> {indicator.historicalCoverage?.first}–
        {indicator.historicalCoverage?.last} · {rows.length} observaciones. Se
        muestran aquí las medias mensuales originales; el dato principal
        superior conserva la magnitud desestacionalizada.
      </p>
      {latest && (
        <p>
          <strong>Último mes:</strong> {latest.period} ·{" "}
          {formatNumber(latest.value)} afiliados · variación mensual{" "}
          {latest.monthlyChangePct == null
            ? "no disponible"
            : `${formatNumber(latest.monthlyChangePct)} %`}{" "}
          · interanual{" "}
          {latest.yearlyChangePct == null
            ? "no disponible"
            : `${formatNumber(latest.yearlyChangePct)} %`}
          .
        </p>
      )}
      <h5>Media anual de afiliación</h5>
      <LineChart observations={annual} />
      <button
        type="button"
        className="indicatorDataToggle"
        onClick={() => setShowData((value) => !value)}
      >
        {showData ? "OCULTAR DATOS" : "VER DATOS"}
      </button>
      {showData && (
        <ul className="indicatorHistory">
          {annual.map((o) => (
            <li key={o.period}>
              {o.period}: <strong>{formatNumber(o.value)}</strong>
              {o.provisional ? " · provisional" : ""}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
function FinancialAutonomyDetail({ indicator }: { indicator: Indicator }) {
  const [showData, setShowData] = useState(false);
  const rows = (indicator.observations || []).filter(
    (o) => /^\d{4}$/.test(o.period) && Number(o.period) >= 2003,
  );
  const series = (
    key: "autonomyPct" | "dependencePct" | "contributionCoveragePct",
  ) =>
    rows.map((o) => ({
      ...o,
      value: (o as Observation & Record<string, number>)[key],
    }));
  return (
    <div className="affiliationDetail">
      <h5>Autonomía financiera</h5>
      <LineChart observations={series("autonomyPct")} />
      <h5>Dependencia estatal</h5>
      <LineChart observations={series("dependencePct")} />
      <h5>Cobertura mediante cotizaciones</h5>
      <LineChart observations={series("contributionCoveragePct")} />
      <button
        type="button"
        className="indicatorDataToggle"
        onClick={() => setShowData((v) => !v)}
      >
        {showData ? "OCULTAR DATOS" : "VER DATOS"}
      </button>
      {showData && (
        <ul className="indicatorHistory">
          {rows.map((o) => (
            <li key={o.period}>
              {o.period}: autonomía{" "}
              <strong>
                {formatNumber(
                  (o as Observation & Record<string, number>).autonomyPct,
                )}{" "}
                %
              </strong>{" "}
              · dependencia{" "}
              {formatNumber(
                (o as Observation & Record<string, number>).dependencePct,
              )}{" "}
              % · cobertura{" "}
              {formatNumber(
                (o as Observation & Record<string, number>)
                  .contributionCoveragePct,
              )}{" "}
              %
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
function iconFor(id: string) {
  const icons: Record<string, string> = {
    "produccion-industrial": "🏭",
    afiliacion: "👥",
    "paro-registrado": "🧑‍💼",
    "tasa-paro-epa": "📉",
    "pib-tasa-interanual": "📊",
    "ipc-general": "🛒",
    "coste-salarial-real": "💶",
    vivienda: "🏠",
    "deuda-publica": "🏛️",
    "comercio-minorista": "🛍️",
    "pension-jubilacion-media": "👵",
    "pension-media": "💳",
    smi: "💰",
    arope: "🤝",
    "productividad-hora": "⚙️",
    "deficit-publico": "📚",
    "salario-medio": "💼",
    gini: "⚖️",
    "pensionistas-total": "👨‍👩‍👧‍👦",
    "coste-pensiones-mensual": "🧾",
  };
  return icons[id] || "📈";
}
function observationDate(period: string) {
  const y = period.match(/(\d{4})/);
  if (!y) return 0;
  const m = period.match(
    /(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)/i,
  );
  const months = [
    "enero",
    "febrero",
    "marzo",
    "abril",
    "mayo",
    "junio",
    "julio",
    "agosto",
    "septiembre",
    "octubre",
    "noviembre",
    "diciembre",
  ];
  return Number(y[1]) * 12 + (m ? months.indexOf(m[1].toLowerCase()) : 0);
}
function governmentFor(period: string) {
  // Solo identifica el tramo temporal del gobierno, sin atribuir causalidad política.
  const d = observationDate(period);
  if (d < 1976 * 12 + 7) return "Franquismo";
  if (d < 1982 * 12 + 11) return "UCD";
  if (d < 1996 * 12) return "PSOE";
  if (d < 2004 * 12 + 3) return "PP";
  if (d < 2011 * 12 + 11) return "PSOE";
  if (d < 2018 * 12 + 5) return "PP";
  return "PSOE";
}
function shortPeriod(period: string) {
  const match = period.match(
    /(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s+de\s+(\d{4})/i,
  );
  if (!match) return period;
  const months = [
    "enero",
    "febrero",
    "marzo",
    "abril",
    "mayo",
    "junio",
    "julio",
    "agosto",
    "septiembre",
    "octubre",
    "noviembre",
    "diciembre",
  ];
  return `${String(months.indexOf(match[1].toLowerCase()) + 1).padStart(2, "0")}/${match[2].slice(-2)}`;
}
function LineChart({ observations }: { observations: Observation[] }) {
  const host = useRef<HTMLDivElement | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  useEffect(() => {
    if (!host.current) return;
    const chart = echarts.init(host.current);
    const labels = observations.map((o) => shortPeriod(o.period));
    const values = observations.map((o) => o.value);
    const governments = observations.map((o) => governmentFor(o.period));
    const palette: Record<string, string> = {
      Franquismo: "#6b7280",
      UCD: "#d28b22",
      PSOE: "#c43d4b",
      PP: "#1c5aa6",
    };
    const series = [...new Set(governments)].map((government) => ({
      name: government,
      type: "line",
      data: observations.map((_, i) => governments[i] === government || governments[i - 1] === government || governments[i + 1] === government ? values[i] : null),
      connectNulls: false,
      smooth: false,
      symbol: "none",
      lineStyle: { width: 3, color: palette[government] },
      itemStyle: { color: palette[government] },
    }));
    chart.setOption({
      animation: true,
      grid: { left: 48, right: 18, top: 18, bottom: 42 },
      tooltip: {
        trigger: "axis",
        confine: true,
        backgroundColor: "#fff8e8",
        borderColor: "#e4d3ad",
        borderWidth: 1,
        textStyle: { color: "#24362f", fontWeight: "bold" },
        formatter: (params: any) => {
          const p = Array.isArray(params) ? params[0] : params;
          const o = observations[p.dataIndex];
          return (
            "<strong>" +
            shortPeriod(o.period) +
            "</strong><br/>" +
            formatNumber(o.value)
          );
        },
      },
      xAxis: {
        type: "category",
        data: labels,
        boundaryGap: false,
        axisLabel: { color: "#526b60", fontSize: 12 },
        axisLine: { lineStyle: { color: "#b8cec3" } },
        splitLine: {
          show: true,
          lineStyle: { color: "#dbe8e0", type: "dashed" },
        },
      },
      yAxis: {
        type: "value",
        scale: true,
        axisLabel: {
          color: "#526b60",
          fontSize: 12,
          formatter: (v: number) => formatNumber(v),
        },
        splitLine: { lineStyle: { color: "#dbe8e0", type: "dashed" } },
      },
      dataZoom: [
        {
          type: "inside",
          start: 0,
          end: 100,
          zoomLock: false,
          moveOnMouseMove: true,
          moveOnMouseWheel: false,
          zoomOnMouseWheel: false,
        },
      ],
      series,
    });
    chart.setOption({ tooltip: { position: (_p: any, _q: any, _d: any, _r: any, size: any) => [0, Math.max(0, -size.contentSize[1] - 12)] } });
    chart.on("click", (event: any) => {
      if (typeof event.dataIndex === "number") setSelected(event.dataIndex);
    });
    const resize = () => chart.resize();
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      chart.dispose();
    };
  }, [observations]);
  return (
    <div className="indicatorChartEcharts">
      <div ref={host} style={{ width: "100%", height: 260 }} />
      {selected !== null && (
        <div className="chartPointDetails" role="status">
          <strong>{shortPeriod(observations[selected].period)}</strong>
          <span>{formatNumber(observations[selected].value)}</span>
        </div>
      )}
    </div>
  );
}
async function fetchRefreshJson(url: string, init?: RequestInit, attempts = 3) {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(url, { ...init, cache: "no-store" });
      const text = await response.text();
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      try { return JSON.parse(text); } catch { throw new Error("Respuesta no JSON"); }
    } catch (error) {
      lastError = error instanceof Error ? error : new Error("Error de comunicación");
      if (attempt < attempts - 1) await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
    }
  }
  throw lastError || new Error("No se pudo consultar el estado");
}
export default function IndicadoresSocioeconomicos(props: {
  authorized?: boolean;
}) {
  const authorized = Boolean(props.authorized);
  const [data, setData] = useState<Dataset | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState("");
  const [showRefreshKey, setShowRefreshKey] = useState(false);
  const [historyOpen, setHistoryOpen] = useState<Record<string, boolean>>({});
  const [dataOpen, setDataOpen] = useState<Record<string, boolean>>({});
  const [refreshStartedAt, setRefreshStartedAt] = useState("");
  const refreshIndicators = async () => {
    setRefreshing(true);
    setNotice("Solicitando actualización de indicadores…");
    const startedAt = new Date(Date.now() - 10_000).toISOString();
    localStorage.setItem("indicators-refresh-started-at", startedAt);
    setRefreshStartedAt(startedAt);
    try {
      const response = await fetch("./api/refresh-indicators", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(body.error || "No se pudo iniciar la actualización");
      const previousSnapshot = data?.snapshotDate || "";
      let completed = false;
      for (let attempt = 0; attempt < 120; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 5000));
        const status = await fetchRefreshJson("./api/status?kind=indicators&after=" + encodeURIComponent(startedAt));
        setNotice(status.label || "Actualizando indicadores…");
        if (status.stage === "error") throw new Error(status.label || "La actualización terminó con error");
        if (status.stage === "completed") {
          const latest = await fetchRefreshJson("./data/socioeconomic-indicators.json?refresh=" + Date.now());
          if (latest.snapshotDate !== previousSnapshot && status.headSha) {
            let published = false;
            for (let deploymentAttempt = 0; deploymentAttempt < 60; deploymentAttempt += 1) {
              setNotice("Esperando publicación en Vercel…");
              const deployment = await fetchRefreshJson("./api/status?kind=deployment&sha=" + encodeURIComponent(status.headSha || "") + "&after=" + encodeURIComponent(startedAt));
              if (deployment.stage === "error" || deployment.stage === "unavailable") throw new Error(deployment.label || "No se pudo verificar Vercel");
              if (deployment.stage === "ready") { published = true; break; }
              await new Promise((resolve) => setTimeout(resolve, 5000));
            }
            if (!published) throw new Error("No se pudo confirmar la publicación en Vercel dentro del tiempo máximo");
            const verified = await fetchRefreshJson("./data/socioeconomic-indicators.json?verified=" + Date.now());
            if (verified.snapshotDate === previousSnapshot) throw new Error("Vercel está listo, pero aún sirve datos anteriores");
            setData(verified);
            setNotice("Indicadores actualizados. Recargando…");
          } else if (latest.snapshotDate === previousSnapshot) {
            setData(latest);
            setNotice("Todos los indicadores ya estaban al día. Recargando…");
          } else {
            throw new Error("GitHub terminó, pero no se identificó el commit de datos generado");
          }
          completed = true;
          localStorage.removeItem("indicators-refresh-started-at");
          setRefreshStartedAt("");
          window.setTimeout(() => window.location.reload(), 500);
          break;
        }
      }
      if (!completed) throw new Error("La actualización está tardando más de lo esperado");
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "No se pudo iniciar la actualización",
      );
    } finally {
      setRefreshing(false);
    }
  };
  useEffect(() => {
    const startedAt = localStorage.getItem("indicators-refresh-started-at");
    if (!startedAt) return;
    setRefreshStartedAt(startedAt);
    setNotice("Actualización de indicadores en curso…");
    let cancelled = false;
    const check = async () => {
      try {
        const body = await fetchRefreshJson("./api/status?kind=indicators&after=" + encodeURIComponent(startedAt));
        if (cancelled) return;
        setNotice(body.label || "Actualización de indicadores en curso…");
        if (body.stage === "completed") {
          localStorage.removeItem("indicators-refresh-started-at");
          setRefreshStartedAt("");
          setNotice("Indicadores actualizados. Recargando…");
          window.setTimeout(() => window.location.reload(), 500);
        } else if (body.stage === "error") {
          localStorage.removeItem("indicators-refresh-started-at");
          setRefreshStartedAt("");
        }
      } catch {
        if (!cancelled) setNotice("Actualización de indicadores en curso…");
      }
    };
    check();
    const timer = window.setInterval(check, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    fetch("./data/socioeconomic-indicators.json?" + Date.now(), {
      cache: "no-store",
    })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then(setData)
      .catch(() =>
        setError("No se pudo cargar la fotografía inicial de indicadores."),
      );
  }, []);
  const groups = useMemo(
    () => (data ? [...new Set(data.indicators.map((i) => i.group))] : []),
    [data],
  );
  const changedIndicators = useMemo(
    () =>
      data
        ? data.indicators.filter((i) =>
            changedInLatestUpdate(i, data.snapshotDate),
          )
        : [],
    [data],
  );
  const qualityCounts = useMemo(() => {
    const counts = { verified: 0, pending: 0, stale: 0, unavailable: 0 };
    data?.indicators.forEach((i) => { counts[qualityState(i).key] += 1; });
    return counts;
  }, [data]);
  if (error)
    return (
      <section className="indicatorsPanel">
        <p className="trackingNotice">{error}</p>
      </section>
    );
  if (!data)
    return (
      <section className="indicatorsPanel">
        <p>Cargando indicadores…</p>
      </section>
    );
  return (
    <section
      className="indicatorsPanel"
      aria-label="Evolución socioeconómica de España"
    >
      {" "}
      <div className="sectionHead indicatorsSectionHead">
        <h2>Evolución socioeconómica de España</h2>
        <p className="indicatorLastUpdate">
          Datos actualizados por última vez:{" "}
          <strong>{formatDate(data.snapshotDate)}</strong>
        </p>
      </div>{" "}
      {false && <div className="indicatorQualityPanel" role="status" aria-label="Estado de calidad de los indicadores">
        <strong>{data.indicators.length} indicadores</strong>
        <span className="qualityCount qualityCount--verified">✓ {qualityCounts.verified} actualizados y verificados</span>
        <span className="qualityCount qualityCount--pending">⚠ {qualityCounts.pending} pendientes de verificación</span>
        <span className="qualityCount qualityCount--stale">! {qualityCounts.stale} desactualizados o con error</span>
        <span className="qualityCount qualityCount--unavailable">– {qualityCounts.unavailable} sin datos disponibles</span>
        {(qualityCounts.pending + qualityCounts.stale + qualityCounts.unavailable) > 0 && <strong className="qualityIncomplete">ACTUALIZACIÓN INCOMPLETA</strong>}
      </div>}
      {authorized && (
        <div className="indicatorToolbar">
          <button
            className="indicatorRefreshButton"
            type="button"
            onClick={refreshIndicators}
            disabled={refreshing}
          >
            {refreshing ? "ACTUALIZANDO…" : "ACTUALIZAR INDICADORES"}
          </button>
        </div>
      )}{" "}
      {authorized && notice && (
        <p className="indicatorNotice" role="status">
          {notice}
        </p>
      )}{" "}
      {authorized && changedIndicators.length > 0 && (
        <div className="indicatorChanges" role="status">
          <strong>Han cambiado en la última actualización:</strong>
          <span>{changedIndicators.map((i) => i.name).join(" · ")}</span>
        </div>
      )}{" "}
      <div className="indicatorGroups">
        {groups.map((group) => (
          <section className="indicatorGroup" key={group}>
            <h3>{group}</h3>
            <div className="indicatorGrid">
              {data.indicators
                .filter((i) => i.group === group)
                .map((i) => (
                  <article
                    className={`indicatorCard${changedInLatestUpdate(i, data.snapshotDate) ? " indicatorCard--changed" : ""}`}
                    key={i.id}
                  >
                    <div className="indicatorCardTop">
                      <span>{i.frequency}</span>
                    </div>
                    <h4>
                      <span className="indicatorIcon" aria-hidden="true">
                        {iconFor(i.id)}
                      </span>{" "}
                      {i.name}
                      {changedInLatestUpdate(i, data.snapshotDate) && (
                        <span className="indicatorChangedBadge">
                          Actualizado
                        </span>
                      )}
                    </h4>
                    {(
                      <strong
                        className={`indicatorValue indicatorValue--${trendFor(i).tone}`}
                      >
                        {displayedIndicator(i).value === null
                          ? "Pendiente de fuente oficial"
                          : formatNumber(displayedIndicator(i).value as number)}
                      </strong>
                    )}
                    {(() => {
                      const trend = trendFor(i);
                      return (
                        trend.label && (
                          <p
                            className={`indicatorTrend indicatorTrend--${trend.tone}`}
                          >
                            <span aria-hidden="true">●</span> {trend.label}
                          </p>
                        )
                      );
                    })()}
                    <p>
                      Unidad: {displayedIndicator(i).unit}
                      {displayedIndicator(i).period && <> · Periodo: {displayedIndicator(i).period}</>}
                    </p>
                    <p>
                      <strong>Frecuencia:</strong> {i.frequency}
                    </p>
                    {i.schedule && (
                      <p>
                        <strong>Próxima ventana:</strong>{" "}
                        {i.schedule.nextWindow}
                        <br />
                        <span>{i.schedule.scheduleNote}</span>
                      </p>
                    )}
                    <p>{publicationLabel(i)}</p>
                    {i.id === "equilibrio-financiero-seguridad-social" &&
                      (i.observations?.find((o) =>
                        /2026/.test(String(o.period)),
                      ) ||
                        i.observations?.[i.observations.length - 1]) && (
                        <div className="indicatorFinancialSummary">
                          <p>
                            <strong>Autonomía financiera</strong>
                            <br />
                            {formatNumber(
                              (
                                (i.observations.find((o) =>
                                  /2026/.test(String(o.period)),
                                ) || i.observations[i.observations.length - 1]) as Observation & {
                                  autonomyPct: number;
                                }
                              ).autonomyPct,
                            )}{" "}
                            %<br />
                            <small>
                              Gasto cubierto sin transferencias estatales.
                            </small>
                          </p>
                          <p>
                            <strong>Dependencia estatal</strong>
                            <br />
                            {formatNumber(
                              (
                                (i.observations.find((o) =>
                                  /2026/.test(String(o.period)),
                                ) || i.observations[i.observations.length - 1]) as Observation & {
                                  dependencePct: number;
                                }
                              ).dependencePct,
                            )}{" "}
                            %<br />
                            <small>Ingresos procedentes del Estado.</small>
                          </p>
                          <p>
                            <strong>Cobertura mediante cotizaciones</strong>
                            <br />
                            {formatNumber(
                              (
                                (i.observations.find((o) =>
                                  /2026/.test(String(o.period)),
                                ) || i.observations[i.observations.length - 1]) as Observation & {
                                  contributionCoveragePct: number;
                                }
                              ).contributionCoveragePct,
                            )}{" "}
                            %<br />
                            <small>Gasto cubierto mediante cotizaciones.</small>
                          </p>
                          <p>
                            Estas tasas no tienen que sumar 100: autonomía y
                            cobertura se calculan sobre el gasto; dependencia,
                            sobre los ingresos.
                          </p>
                        </div>
                      )}
                    <details className="indicatorDescription">
                      <summary>Cómo interpretarlo</summary>
                      <div>
                        <h5>Definición del indicador</h5>
                        <p>
                          {i.description ||
                            "Este indicador ayuda a seguir la evolución socioeconómica."}
                        </p>
                        <h5>Interpretación del dato</h5>
                        <p>
                          {dynamicInterpretation(i, displayedIndicator(i))}
                        </p>
                      </div>
                    </details>
                    {((i.id === "afiliacion" &&
                      (i.originalObservations?.length || 0) > 1) ||
                      (i.observations && i.observations.length > 1)) &&
                      GRAPHABLE_IDS.has(i.id) && (
                        <>
                          <button
                            className="indicatorChartToggle"
                            type="button"
                            onClick={() =>
                              setHistoryOpen((v) => ({
                                ...v,
                                [i.id]: !v[i.id],
                              }))
                            }
                          >
                            <span aria-hidden="true">▥</span>{" "}
                            {historyOpen[i.id]
                              ? "Ocultar gráfico"
                              : "Ver gráfico"}{" "}
                            <span aria-hidden="true">
                              {historyOpen[i.id] ? "⌃" : "⌄"}
                            </span>
                          </button>
                          {historyOpen[i.id] && i.id === "afiliacion" ? (
                            <AffiliationDetail indicator={i} />
                          ) : historyOpen[i.id] &&
                            i.id ===
                              "equilibrio-financiero-seguridad-social" ? (
                            <FinancialAutonomyDetail indicator={i} />
                          ) : historyOpen[i.id] ? (
                            <>
                              {i.id === "ipc-pensiones-comparativa" ? <PensionIpcComparison indicator={i} /> : <LineChart observations={historyFor(i)} />}
                              {i.id !== "ipc-pensiones-comparativa" && <button
                                type="button"
                                className="indicatorDataToggle"
                                onClick={() =>
                                  setDataOpen((v) => ({
                                    ...v,
                                    [i.id]: !v[i.id],
                                  }))
                                }
                              >
                                {dataOpen[i.id] ? "OCULTAR DATOS" : "VER DATOS"}
                              </button>}
                              {dataOpen[i.id] && (
                                <ul className="indicatorHistory">
                                  {historyFor(i).map((o, index) => (
                                    <li key={o.period + o.publishedAt + index}>
                                      {o.period}:{" "}
                                      <strong>{formatNumber(o.value)}</strong>
                                      {o.provisional ? " · provisional" : ""}
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </>
                          ) : null}
                        </>
                      )}
                    <a
                      className="indicatorSource"
                      href={i.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Fuente: {i.sourceName}
                    </a>
                  </article>
                ))}
            </div>
          </section>
        ))}
      </div>{" "}
    </section>
  );
}
