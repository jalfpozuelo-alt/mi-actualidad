import fs from 'node:fs/promises';
import { mergeIndicatorDataset } from './indicator-history.mjs';

const DATA='public/data/socioeconomic-indicators.json';

async function fetchEurostatDeficit(indicator){
  const url='https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/gov_10dd_edpt1?geo=ES&unit=PC_GDP&na_item=B9&sector=S13&time=2025';
  const response=await fetch(url);
  if(!response.ok) throw new Error('Eurostat no disponible');
  const json=await response.json();
  const value=Number(json.value?.[0]);
  if(!Number.isFinite(value)) throw new Error('Eurostat devolvió un valor no numérico');
  return [{period:'2025',value,publishedAt:new Date().toISOString().slice(0,10),provisional:false}];
}


async function fetchOfficialPageValue(indicator, pattern, label){
  const response=await fetch(indicator.sourceUrl, {headers:{'user-agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36'}});
  if(!response.ok) throw new Error(`${label}: fuente no disponible`);
  const text=(await response.text()).replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ');
  const match=text.match(pattern);
  if(!match) throw new Error(`${label}: no se encontró un valor verificable`);
  const value=Number(match[1].replace(/\./g,'').replace(',','.'));
  if(!Number.isFinite(value)) throw new Error(`${label}: valor no numérico`);
  return [{period:indicator.period||new Date().toISOString().slice(0,7),value,publishedAt:new Date().toISOString().slice(0,10),provisional:false}];
}
async function fetchSepe(indicator){return fetchOfficialPageValue(indicator,/se sit[uú]a en\s*([\d.]+)/i,'SEPE');}
async function fetchSeguridadSocial(indicator){return fetchOfficialPageValue(indicator,/(?:alcanza|registra)\s+los\s+([\d.]+)\s+(?:ocupados|afiliados)/i,'Seguridad Social');}

const PAGE_RULES = {
  'pib-real': { label: 'PIB real', pattern: /PIB[\s\S]{0,500}?([+-]?\d+(?:[.,]\d+)?)\s*%/i },
  'ipc-general': { label: 'IPC', pattern: /(?:IPC|inflaci[oó]n)[\s\S]{0,500}?([+-]?\d+(?:[.,]\d+)?)\s*%/i },
  'coste-salarial-real': { label: 'ETCL', pattern: /coste salarial[\s\S]{0,500}?([+-]?\d+(?:[.,]\d+)?)\s*%/i },
  'vivienda': { label: 'IPV', pattern: /(?:precio de la vivienda|IPV)[\s\S]{0,500}?([+-]?\d+(?:[.,]\d+)?)\s*%/i },
  'deuda-publica': { label: 'deuda pública', pattern: /deuda[^%]{0,120}?([+-]?\d+(?:[.,]\d+)?)\s*%\s*(?:del )?PIB/i },
  'produccion-industrial': { label: 'IPI', pattern: /producci[oó]n industrial[\s\S]{0,500}?([+-]?\d+(?:[.,]\d+)?)\s*%/i },
  'comercio-minorista': { label: 'ICM', pattern: /comercio minorista[\s\S]{0,500}?([+-]?\d+(?:[.,]\d+)?)\s*%/i },
  'pension-media': { label: 'pensión media', pattern: /pensi[oó]n media[\s\S]{0,500}?([\d.]+(?:,\d+)?)/i },
  'pensionistas-total': { label: 'personas pensionistas', pattern: /([\d.,]+)\s+millones de personas pensionistas/i },
  'coste-pensiones-mensual': { label: 'coste mensual de pensiones', pattern: /nómina[^\d]{0,80}([\d.,]+)\s+millones de euros/i },
  'pension-jubilacion-media': { label: 'pensión media de jubilación', pattern: /pensi[oó]n media de jubilaci[oó]n[\s\S]{0,500}?([\d.]+(?:,[\d]+)?)\s*(?:euros?|€)/i },  'smi': { label: 'SMI', pattern: /salario m[ií]nimo[\s\S]{0,800}?([\d.]+(?:,\d+)?)\s*(?:euros?|€)/i },
  'arope': { label: 'AROPE', pattern: /(?:AROPE|riesgo de pobreza)[\s\S]{0,500}?([+-]?\d+(?:[.,]\d+)?)\s*%/i },
  'productividad-hora': { label: 'productividad', pattern: /productividad[\s\S]{0,500}?([+-]?\d+(?:[.,]\d+)?)\s*%/i },
  'salario-medio': { label: 'salario medio', pattern: /salario medio[\s\S]{0,500}?([\d.]+(?:,\d+)?)/i },
  'gini': { label: 'Gini', pattern: /(?:Gini|desigualdad)[\s\S]{0,500}?([+-]?\d+(?:[.,]\d+)?)/i }
};

const VALUE_RANGES = {
  'smi': [700, 3000],
  'pension-jubilacion-media': [500, 4000],
  'pension-media': [400, 4000],
  'salario-medio': [500, 10000],
  'pensionistas-total': [1000000, 20000000],
  'coste-pensiones-mensual': [1000, 30000],
  'gini': [0, 100],
  'tasa-paro-epa': [0, 50],
  'productividad-hora': [-50, 50]
};

function assertPlausibleValue(indicator, value){
  const range=VALUE_RANGES[indicator.id];
  if(range && (value<range[0] || value>range[1])){
    throw new Error(`${indicator.id}: valor fuera de rango (${value}); se conserva el último dato válido`);
  }
  return value;
}

function parseLocalizedNumber(value){
  const normalized=String(value).replace(/\./g,'').replace(',','.');
  const result=Number(normalized);
  if(!Number.isFinite(result)) throw new Error('valor no numérico');
  return result;
}

async function fetchReleaseValue(indicator){
  const rule=PAGE_RULES[indicator.id];
  if(!rule) throw new Error(`${indicator.id}: falta regla de extracción`);
  const response=await fetch(indicator.sourceUrl,{headers:{'user-agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36'}});
  if(!response.ok) throw new Error(`${rule.label}: fuente respondió ${response.status}`);
  const raw=await response.text();
  const text=raw.replace(new RegExp('<script[\s\S]*?</script>','gi'),' ').replace(new RegExp('<style[\s\S]*?</style>','gi'),' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;/gi,' ');
  const match=text.match(rule.pattern);
  if(!match) throw new Error(`${rule.label}: no hay dato publicado identificable`);
  let value=parseLocalizedNumber(match[1]);
  if(indicator.id==='pensionistas-total' && value<100) value*=1000000;
  value=assertPlausibleValue(indicator,value);
  const period=indicator.period || new Date().toISOString().slice(0,10);
  return [{period,value,publishedAt:new Date().toISOString().slice(0,10),provisional:true}];
}

async function fetchIneSeries(indicator){
  const seriesId=indicator.query?.seriesId;
  if(!seriesId) throw new Error('INE: falta seriesId configurado');
  const url=`https://servicios.ine.es/wstempus/js/ES/DATOS_SERIE/${seriesId}?nult=400`;
  const response=await fetch(url);
  if(!response.ok) throw new Error(`INE no disponible para ${seriesId}`);
  const json=await response.json();
  const series=Array.isArray(json)?json[0]:json;
  const values=series?.Data||series?.data||[];
  return values.map(item=>({period:String(item.Anyo??item.periodo??item.Periodo),value:Number(String(item.Valor??item.value).replace(',','.')),publishedAt:new Date().toISOString().slice(0,10),provisional:false})).filter(item=>item.period&&Number.isFinite(item.value));
}

const adapters={
  'deficit-publico': fetchEurostatDeficit,
  'tasa-paro-epa': fetchIneSeries,
  'produccion-industrial': fetchIneSeries,
  'arope': fetchIneSeries,
  'paro-registrado': fetchSepe,
  'afiliacion': fetchSeguridadSocial,
  ...Object.fromEntries(Object.keys(PAGE_RULES).map(id=>[id,fetchReleaseValue]))
};


const dataset=JSON.parse(await fs.readFile(DATA,'utf8'));
const incoming={};
const checked=[];
const errors=[];
async function checkSource(indicator){
  if(!indicator.sourceUrl) throw new Error('falta fuente oficial');
  const response=await fetch(indicator.sourceUrl,{headers:{'user-agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36'}});
  if(!response.ok) throw new Error(`fuente oficial respondió ${response.status}`);
  return [];
}
for(const indicator of dataset.indicators){
  const adapter=adapters[indicator.id] || checkSource;
  try {
    const observations=await adapter(indicator);
    checked.push({id:indicator.id,status:observations.length?'dato disponible':'sin dato nuevo'});
    if(observations.length) incoming[indicator.id]=observations;
  }
  catch(error) { errors.push({id:indicator.id,message:error instanceof Error?error.message:String(error)}); }
}
const merged=mergeIndicatorDataset(dataset,incoming);
await fs.writeFile(DATA,JSON.stringify(merged,null,2)+'\n');
if(errors.length) console.warn(JSON.stringify({checked,errors},null,2));
console.log(JSON.stringify({checked,updated:Object.keys(incoming),errors:errors.length,message:'Fuentes comprobadas; se publican solo datos nuevos verificables y se conserva el último dato válido ante errores'},null,2));
