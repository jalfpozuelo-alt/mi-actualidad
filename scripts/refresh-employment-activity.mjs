import fs from 'node:fs/promises';

const DATA='public/data/socioeconomic-indicators.json';
const EURO='https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/';

async function eurostat(path, params){
  const url=EURO+path+'?'+new URLSearchParams(params);
  const r=await fetch(url); if(!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.json();
}
function rows(j){
  const ids=j.id, sizes=j.size, index=j.dimension.time.category.index||{};
  const values=j.value||{}; const times=Object.entries(index).sort((a,b)=>a[1]-b[1]);
  const fixedIds=ids.filter(x=>x!=='time');
  const fixedSizes=ids.filter(x=>x!=='time').map(x=>j.size[ids.indexOf(x)]);
  const wanted=[];
  for(const [period,tidx] of times){
    let offset=tidx;
    for(let k=fixedIds.length-1;k>=0;k--) offset+=0*fixedSizes[k];
    const value=values[offset]??values[String(offset)];
    if(value!==undefined&&Number.isFinite(Number(value))) wanted.push({period,value:Number(value)});
  }
  return wanted;
}
async function fetchSeries(path,params){
  const j=await eurostat(path,params); const index=j.dimension.time.category.index||{}; const values=j.value||{};
  const entries=Object.entries(index).sort((a,b)=>a[1]-b[1]);
  return entries.map(([period,idx])=>({period,value:Number(values[idx]??values[String(idx)])})).filter(x=>Number.isFinite(x.value));
}
async function fetchLevelSeries(path,params){
  const j=await eurostat(path,params); const index=j.dimension?.time?.category?.index||{}; const values=j.value||{};
  return Object.entries(index).sort((a,b)=>a[1]-b[1]).map(([period,idx])=>({period,value:Number(values[idx]??values[String(idx)])})).filter(x=>Number.isFinite(x.value));
}
function currentYearAccumulation(levels){
  const q=levels.filter(x=>/^\d{4}-Q[1-4]$/.test(x.period)); if(!q.length)return null;
  const latestYear=Math.max(...q.map(x=>Number(x.period.slice(0,4))));
  const latest=q.filter(x=>x.period.startsWith(`${latestYear}-`)).sort((a,b)=>a.period.localeCompare(b.period));
  const previous=q.filter(x=>x.period.startsWith(`${latestYear-1}-`)).sort((a,b)=>a.period.localeCompare(b.period)).slice(0,latest.length);
  if(latest.length<2||previous.length!==latest.length)return null;
  const total=latest.reduce((s,x)=>s+x.value,0), prior=previous.reduce((s,x)=>s+x.value,0);
  if(!prior)return null;
  return {value:(total/prior-1)*100,period:`${latestYear} T1–T${latest.length} acumulado`,quarters:latest.length};
}
async function fetchIneQuarterly(seriesId){
  const r=await fetch(`https://servicios.ine.es/wstempus/js/ES/DATOS_SERIE/${seriesId}?date=20000101:`);if(!r.ok)throw new Error(`INE ${seriesId}: HTTP ${r.status}`);
  const j=await r.json();const data=(Array.isArray(j)?j[0]:j)?.Data||[];const q={19:'T1',20:'T2',21:'T3',22:'T4'};
  return data.map(x=>({period:`${x.Anyo} ${q[x.FK_Periodo]||''}`.trim(),value:Number(x.Valor)})).filter(x=>x.period&&!Number.isNaN(x.value));
}
function annual(rows){return rows.filter(x=>/^\d{4}$/.test(x.period));}
function merge(indicator, incoming){
  const map=new Map((indicator.observations||[]).map(x=>[x.period,x]));
  for(const row of incoming) map.set(row.period,{...map.get(row.period),...row,publishedAt:new Date().toISOString().slice(0,10),provisional:false});
  const observations=[...map.values()].sort((a,b)=>a.period.localeCompare(b.period));
  const last=observations.at(-1); return {...indicator,value:last?.value??indicator.value,period:last?.period??indicator.period,publishedAt:last?.publishedAt??indicator.publishedAt,observations};
}
const desc={
  'tasa-empleo':i=>`La tasa de empleo es del ${i.value} % en ${i.period}: indica qué proporción de las personas de 20 a 64 años está ocupada.`,
  'tasa-temporalidad':i=>`La temporalidad es del ${i.value} % en ${i.period}: indica la proporción de asalariados con contrato temporal.`,
  'pib-real-per-capita':i=>`El PIB real por habitante varía un ${i.value} % en ${i.period}; compara el volumen producido por persona con el año anterior.`,
  'inversion':i=>`La formación bruta de capital fijo varía un ${i.value} % en ${i.period}; mide el crecimiento real de la inversión.`
};
const dataset=JSON.parse(await fs.readFile(DATA,'utf8'));
const byId=new Map(dataset.indicators.map(i=>[i.id,i]));
const employment=await fetchSeries('lfsi_emp_q',{geo:'ES',indic_em:'EMP_LFS',s_adj:'NSA',sex:'T',age:'Y20-64',unit:'PC_POP',sinceTimePeriod:'2000-Q1'});
const temporary=await fetchSeries('lfsi_pt_q',{geo:'ES',wstatus:'EMP_TEMP',s_adj:'NSA',sex:'T',age:'Y15-64',unit:'PC_EMP',sinceTimePeriod:'2000-Q1'});
const employmentAnnual=await fetchSeries('lfsi_emp_a',{geo:'ES',indic_em:'EMP_LFS',sex:'T',age:'Y20-64',unit:'PC_POP',sinceTimePeriod:'2000'});
const temporaryAnnual=await fetchSeries('lfsi_pt_a',{geo:'ES',wstatus:'EMP_TEMP',sex:'T',age:'Y15-64',unit:'PC_EMP',sinceTimePeriod:'2000'});
const gdpPc=await fetchSeries('nama_10_pc',{geo:'ES',na_item:'B1GQ',unit:'CLV_PCH_PRE_HAB',sinceTimePeriod:'2000'});
const gdpReal=await fetchSeries('nama_10_gdp',{geo:'ES',na_item:'B1GQ',unit:'CLV_PCH_PRE',sinceTimePeriod:'2000'});
const gdpRealQuarterly=await fetchSeries('namq_10_gdp',{geo:'ES',na_item:'B1GQ',unit:'CLV_PCH_SM',sinceTimePeriod:'2000-Q1'});
const gdpNominalQuarterly=await fetchIneQuarterly('CNTR6551');
const investment=await fetchSeries('nama_10_an6',{geo:'ES',asset10:'N11G',unit:'CLV_PCH_PRE',sinceTimePeriod:'2000'});
const nominalLevels=await fetchLevelSeries('namq_10_gdp',{geo:'ES',na_item:'B1GQ',unit:'CP_MEUR',s_adj:'NSA',sinceTimePeriod:'2000-Q1'});
const realLevels=await fetchLevelSeries('namq_10_gdp',{geo:'ES',na_item:'B1GQ',unit:'CLV10_MEUR',s_adj:'NSA',sinceTimePeriod:'2000-Q1'});
const investmentLevels=await fetchLevelSeries('namq_10_an6',{geo:'ES',asset10:'N11G',unit:'CLV10_MEUR',s_adj:'NSA',sinceTimePeriod:'2000-Q1'});
const additions=[
 {id:'tasa-empleo',group:'Empleo',name:'Tasa de empleo (20–64 años)',unit:'%',frequency:'Trimestral y anual',sourceName:'Eurostat · Labour Force Survey',sourceUrl:'https://ec.europa.eu/eurostat/databrowser/view/lfsi_emp_q/default/table?lang=es',query:{provider:'Eurostat',dataset:'lfsi_emp_q/lfsi_emp_a',definition:'20–64 años, sexo total, porcentaje de población'},observations:[...employmentAnnual,...employment]},
 {id:'tasa-temporalidad',group:'Empleo',name:'Tasa de temporalidad laboral',unit:'%',frequency:'Trimestral y anual',sourceName:'Eurostat · Labour Force Survey',sourceUrl:'https://ec.europa.eu/eurostat/databrowser/view/lfsi_pt_q/default/table?lang=es',query:{provider:'Eurostat',dataset:'lfsi_pt_q/lfsi_pt_a',definition:'15–74 años, asalariados, sexo total'},observations:[...temporaryAnnual,...temporary]},
 {id:'pib-real-per-capita',group:'Actividad económica',name:'PIB real por habitante',unit:'%',frequency:'Anual',sourceName:'Eurostat · National accounts',sourceUrl:'https://ec.europa.eu/eurostat/databrowser/view/nama_10_pc/default/table?lang=es',query:{provider:'Eurostat',dataset:'nama_10_pc',unit:'CLV_PCH_PRE'},observations:gdpPc},
 {id:'inversion',group:'Actividad económica',name:'Inversión · formación bruta de capital fijo',unit:'%',frequency:'Anual',sourceName:'Eurostat · National accounts',sourceUrl:'https://ec.europa.eu/eurostat/databrowser/view/nama_10_an6/default/table?lang=es',query:{provider:'Eurostat',dataset:'nama_10_an6',asset10:'N11G',unit:'CLV_PCH_PRE'},observations:investment}
];
const realExisting=byId.get('pib-real');
if(realExisting){const realMerged=merge(realExisting,gdpReal);realMerged.query={provider:'Eurostat',dataset:'namq_10_gdp/nama_10_gdp',unitQuarterly:'CLV_PCH_SM',unitAnnual:'CLV_PCH_PRE',na_item:'B1GQ'};byId.set('pib-real',merge(realMerged,gdpRealQuarterly));}
const nominalExisting=byId.get('pib-tasa-interanual');
if(nominalExisting){const nominalMerged=merge(nominalExisting, gdpNominalQuarterly);nominalMerged.query={provider:'INE',seriesId:'CNTR6551',definition:'PIB a precios corrientes, variación anual, datos no ajustados'};byId.set('pib-tasa-interanual',nominalMerged);}
for(const spec of additions){const existing=byId.get(spec.id);const base=existing||{...spec,value:null,previousValue:null,status:'verified',observations:[]};const merged=merge(base,spec.observations);merged.description=desc[spec.id](merged);byId.set(spec.id,merged);}
for(const [id,levels] of [['pib-tasa-interanual',nominalLevels],['pib-real',realLevels],['inversion',investmentLevels]]){const i=byId.get(id);const accumulated=currentYearAccumulation(levels);if(i&&accumulated){i.value=accumulated.value;i.period=accumulated.period;i.accumulation={...accumulated,source:'Eurostat magnitudes trimestrales oficiales',comparison:'mismo periodo acumulado del año anterior'};}}
// Esta versión se centra exclusivamente en España. No se descargan ni se
// calculan referencias comparativas de la UE para evitar mezclar ámbitos
// geográficos en las fichas nacionales.
for (const indicator of byId.values()) delete indicator.euReference;
const explanations={
 'afiliacion':i=>`Mide cuántas personas figuran afiliadas a la Seguridad Social. El último dato es ${i.value} personas (${i.period}); no equivale necesariamente a empleo medio mensual porque procede de la fuente administrativa publicada.`,
 'paro-registrado':i=>`Mide las personas inscritas como demandantes paradas al cierre de ${i.period}: ${i.value}. No es la tasa EPA y puede verse afectado por cambios administrativos y metodológicos.`,
 'tasa-paro-epa':i=>`La tasa de paro es ${i.value} % en ${i.period}: aproximadamente esa proporción de la población activa no tiene empleo y lo busca. Se compara con otros trimestres en puntos porcentuales.`,
 'tasa-empleo':i=>`La tasa de empleo es ${i.value} % en ${i.period}: aproximadamente ${Math.round(i.value)} de cada 100 personas de 20 a 64 años están ocupadas. Un valor mayor indica mayor participación laboral, aunque no describe por sí solo la calidad del empleo.`,
 'tasa-temporalidad':i=>`La temporalidad es ${i.value} % en ${i.period}: esa proporción de asalariados tiene contrato temporal. Un descenso suele indicar mayor estabilidad, pero debe interpretarse junto con empleo y salarios.`,
 'pib-tasa-interanual':i=>`El PIB nominal acumulado ${i.period} varió ${format(i.value)} % frente al mismo periodo acumulado del año anterior. Incluye el efecto de los precios, por lo que un aumento no implica necesariamente más producción física. Su principal limitación es que no separa crecimiento real e inflación.`,
 'pib-real':i=>`El PIB real acumulado ${i.period} varió ${format(i.value)} % frente al mismo periodo acumulado del año anterior. Es una señal generalmente favorable si es positivo porque refleja más producción descontando los precios, aunque no mide por sí solo el bienestar ni cómo se reparte la renta.`,
 'pib-real-per-capita':i=>`El PIB real por habitante varió ${format(i.value)} % en ${i.period}. Un crecimiento positivo indica más producción real media por persona, aunque no significa que la renta de cada ciudadano haya aumentado en esa proporción ni recoge la distribución.`,
 'inversion':i=>`La formación bruta de capital fijo real acumulada ${i.period} varió ${format(i.value)} % frente al mismo periodo acumulado del año anterior. Un aumento suele indicar más inversión productiva, pero no garantiza por sí solo más empleo o productividad y excluye otros componentes de la demanda.`,
};
function format(v){return Number(v).toLocaleString('es-ES',{maximumFractionDigits:2});}
for(const id of Object.keys(explanations)){const i=byId.get(id);if(i&&Number.isFinite(i.value))i.description=explanations[id](i);}
for(const id of ['produccion-industrial','comercio-minorista','productividad-hora'])byId.delete(id);
const indicators=[...byId.values()];
const snapshot=new Date().toISOString().slice(0,10);
await fs.writeFile(DATA,JSON.stringify({...dataset,snapshotDate:snapshot,indicators},null,2)+'\n');
console.log(JSON.stringify({snapshot,added:additions.map(x=>({id:x.id,observations:x.observations.length,first:x.observations[0]?.period,last:x.observations.at(-1)?.period})),removed:['produccion-industrial','comercio-minorista','productividad-hora']},null,2));
