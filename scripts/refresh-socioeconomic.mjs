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
  const response=await fetch(indicator.sourceUrl, {headers:{'user-agent':'mi-actualidad-indicator-bot/1.0'}});
  if(!response.ok) throw new Error(`${label}: fuente no disponible`);
  const text=(await response.text()).replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ');
  const match=text.match(pattern);
  if(!match) throw new Error(`${label}: no se encontró un valor verificable`);
  const value=Number(match[1].replace(/\./g,'').replace(',','.'));
  if(!Number.isFinite(value)) throw new Error(`${label}: valor no numérico`);
  return [{period:indicator.period||new Date().toISOString().slice(0,7),value,publishedAt:new Date().toISOString().slice(0,10),provisional:false}];
}
async function fetchSepe(indicator){return fetchOfficialPageValue(indicator,/([\\d.]+)\\s+personas[^.]{0,80}(?:paro|desemple)/i,'SEPE');}
async function fetchSeguridadSocial(indicator){return fetchOfficialPageValue(indicator,/([\\d.]+)\\s+(?:afiliad|personas)/i,'Seguridad Social');}

const adapters={
  'deficit-publico': fetchEurostatDeficit,
  'tasa-paro-epa': fetchIneSeries,
  'paro-registrado': fetchSepe,
  'afiliacion': fetchSeguridadSocial
};
async function fetchIneSeries(indicator){
  const seriesId=indicator.query?.seriesId;
  if(!seriesId) throw new Error('INE: falta seriesId configurado');
  const url=`https://servicios.ine.es/wstempus/js/ES/DATOS_SERIE/${seriesId}?nult=120`;
  const response=await fetch(url);
  if(!response.ok) throw new Error(`INE no disponible para ${seriesId}`);
  const json=await response.json();
  const series=Array.isArray(json)?json[0]:json;
  const values=series?.Data||series?.data||[];
  return values.map(item=>({period:String(item.Anyo??item.periodo??item.Periodo),value:Number(String(item.Valor??item.value).replace(',','.')),publishedAt:new Date().toISOString().slice(0,10),provisional:false})).filter(item=>item.period&&Number.isFinite(item.value));
}


const dataset=JSON.parse(await fs.readFile(DATA,'utf8'));
const incoming={};
const checked=[];
const errors=[];
async function checkSource(indicator){
  if(!indicator.sourceUrl) throw new Error('falta fuente oficial');
  const response=await fetch(indicator.sourceUrl,{headers:{'user-agent':'mi-actualidad-indicator-bot/1.0'}});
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
if(errors.length){console.error(JSON.stringify({checked,errors},null,2));process.exitCode=1;}
else console.log(JSON.stringify({checked,updated:Object.keys(incoming),message:'Todas las fuentes comprobadas; solo se incorporan datos nuevos sin duplicar periodos'},null,2));
