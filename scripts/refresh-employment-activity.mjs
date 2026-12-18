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
 {id:'inversion',group:'Actividad económica',name:'Inversión · formación bruta de capital fijo',unit:'%',frequency:'Trimestral y anual',sourceName:'Eurostat · National accounts',sourceUrl:'https://ec.europa.eu/eurostat/databrowser/view/namq_10_an6/default/table?lang=es',query:{provider:'Eurostat',dataset:'namq_10_an6/nama_10_an6',asset10:'N11G',unitQuarterly:'CLV_PCH_SM',unitAnnual:'CLV_PCH_PRE'},observations:investment}
];
const realExisting=byId.get('pib-real');
if(realExisting){const realMerged=merge(realExisting,gdpReal);realMerged.frequency='Trimestral y anual';realMerged.query={provider:'Eurostat',dataset:'namq_10_gdp/nama_10_gdp',unitQuarterly:'CLV_PCH_SM',unitAnnual:'CLV_PCH_PRE',na_item:'B1GQ'};byId.set('pib-real',merge(realMerged,gdpRealQuarterly));}
const nominalExisting=byId.get('pib-tasa-interanual');
if(nominalExisting){const nominalMerged=merge(nominalExisting, gdpNominalQuarterly);nominalMerged.query={provider:'INE',seriesId:'CNTR6551',definition:'PIB a precios corrientes, variación anual, datos no ajustados'};byId.set('pib-tasa-interanual',nominalMerged);}
for(const spec of additions){const existing=byId.get(spec.id);const base=existing||{...spec,value:null,previousValue:null,status:'verified',observations:[]};const merged=merge(base,spec.observations);byId.set(spec.id,merged);}
for(const [id,levels] of [['pib-tasa-interanual',nominalLevels],['pib-real',realLevels],['inversion',investmentLevels]]){const i=byId.get(id);const accumulated=currentYearAccumulation(levels);if(i&&accumulated){i.value=accumulated.value;i.period=accumulated.period;i.accumulation={...accumulated,source:'Eurostat magnitudes trimestrales oficiales',comparison:'mismo periodo acumulado del año anterior'};}}
// Esta versión se centra exclusivamente en España. No se descargan ni se
// calculan referencias comparativas de la UE para evitar mezclar ámbitos
// geográficos en las fichas nacionales.
for (const indicator of byId.values()) delete indicator.euReference;
function format(v){return Number(v).toLocaleString('es-ES',{maximumFractionDigits:2});}
const definitions={
 'afiliacion':'Número de personas que figuran de alta y cotizando en la Seguridad Social. Sirve para seguir el empleo registrado, aunque no equivale exactamente al número de puestos de trabajo.',
 'paro-registrado':'Personas inscritas como demandantes de empleo y clasificadas administrativamente como paradas por el SEPE. Mide desempleo registrado, no toda la falta de empleo.',
 'tasa-paro-epa':'Porcentaje de la población activa que no tiene empleo y lo busca, según la Encuesta de Población Activa del INE.',
 'tasa-empleo':'Porcentaje de personas de 20 a 64 años que están ocupadas. Permite seguir qué parte de ese grupo participa efectivamente en el empleo.',
 'tasa-temporalidad':'Porcentaje de asalariados cuyo contrato es temporal. Ayuda a observar la estabilidad contractual del empleo asalariado.',
 'pib-tasa-interanual':'Variación del producto interior bruto a precios corrientes. Mide el valor monetario de la producción e incorpora tanto cambios de volumen como de precios.',
 'pib-real':'Variación del producto interior bruto en volumen, descontando el efecto de los precios. Mide la evolución de la producción real de la economía.',
 'pib-real-per-capita':'Variación de la producción real media por habitante. Relaciona el volumen de producción con la población, pero no mide directamente la renta de cada persona.',
 'inversion':'Variación real de la formación bruta de capital fijo, que recoge inversión en equipos, construcción y propiedad intelectual.'
};
const interpretations={
 'afiliacion':i=>`El dato de ${i.period} muestra ${i.value} personas afiliadas. Un aumento suele indicar más empleo registrado y cotización; una caída, menos altas. La serie administrativa puede diferir del empleo EPA y una persona puede tener varias relaciones laborales.`,
 'paro-registrado':i=>`En ${i.period} hay ${i.value} personas registradas como paradas. Un descenso suele ser favorable porque implica menos desempleo administrativo; un aumento, desfavorable. No incluye a todas las personas sin trabajo y depende de la inscripción y de los criterios del SEPE.`,
 'tasa-paro-epa':i=>`El ${i.period}, el ${format(i.value)} % de la población activa estaba en paro según la EPA. Un valor más bajo suele ser favorable y uno más alto desfavorable, pero la encuesta tiene márgenes y no coincide exactamente con el paro registrado.`,
 'tasa-empleo':i=>`En ${i.period}, el ${format(i.value)} % de las personas de 20 a 64 años estaba ocupada. Un valor más alto suele ser favorable para la participación laboral, aunque no informa por sí solo de salarios, jornada o calidad del empleo.`,
 'tasa-temporalidad':i=>`En ${i.period}, el ${format(i.value)} % de los asalariados tenía contrato temporal. Un descenso suele apuntar a mayor estabilidad contractual, pero debe interpretarse junto con el nivel de empleo y el resto de condiciones laborales.`,
 'pib-tasa-interanual':i=>`El PIB nominal acumulado ${i.period} creció ${format(i.value)} % frente al mismo periodo anterior. Es positivo para el valor monetario de la actividad, pero puede deberse en parte a precios más altos y no demuestra por sí solo más producción física.`,
 'pib-real':i=>`El PIB real acumulado ${i.period} creció ${format(i.value)} % frente al mismo periodo anterior. Es una señal generalmente favorable de mayor producción, aunque no mide por sí solo bienestar, empleo ni distribución de la renta.`,
 'pib-real-per-capita':i=>`El crecimiento del ${format(i.value)} % en ${i.period} indica más producción real media por habitante que el ejercicio anterior. Es una señal favorable, pero no significa que los ingresos de todos hayan crecido en esa proporción.`,
 'inversion':i=>`La inversión real acumulada ${i.period} creció ${format(i.value)} % frente al mismo periodo anterior. Es una señal generalmente favorable de mayor formación de capital, aunque no garantiza por sí sola más empleo, productividad o bienestar.`
};
for(const id of Object.keys(definitions)){const i=byId.get(id);if(i){i.description=definitions[id];i.interpretation=Number.isFinite(i.value)?interpretations[id](i):'Interpretación pendiente hasta disponer de un dato oficial validado.';}}
for(const id of ['produccion-industrial','comercio-minorista','productividad-hora'])byId.delete(id);
const indicators=[...byId.values()];
const snapshot=new Date().toISOString().slice(0,10);
await fs.writeFile(DATA,JSON.stringify({...dataset,snapshotDate:snapshot,indicators},null,2)+'\n');
console.log(JSON.stringify({snapshot,added:additions.map(x=>({id:x.id,observations:x.observations.length,first:x.observations[0]?.period,last:x.observations.at(-1)?.period})),removed:['produccion-industrial','comercio-minorista','productividad-hora']},null,2));
