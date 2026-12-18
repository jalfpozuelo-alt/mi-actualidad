import {useEffect,useMemo,useRef,useState} from 'react';
import * as echarts from 'echarts';

type Observation={period:string;value:number;publishedAt?:string;officialPublishedAt?:string;ingestedAt?:string;provisional?:boolean};
type Schedule={nextReference:string;nextWindow:string;scheduleNote:string};
type Indicator={id:string;group:string;name:string;unit:string;frequency:string;value:number|null;previousValue:number|null;status:string;period?:string;publishedAt?:string;officialPublishedAt?:string;ingestedAt?:string;observations?:Observation[];initialValue?:number|null;initialPeriod?:string;initialPublishedAt?:string;schedule?:Schedule;description?:string;interpretation?:string;sourceName:string;sourceUrl:string};
type Dataset={snapshotDate:string;referenceLabel:string;indicators:Indicator[]};

const esNumber=new Intl.NumberFormat('es-ES',{maximumFractionDigits:2});
function formatNumber(value:number){return esNumber.format(value);}
function formatDate(value:string){const parts=value.split('-');if(parts.length===3)return `${parts[2]}/${parts[1]}/${parts[0]}`;return value;}
function publicationLabel(i:Indicator){return i.officialPublishedAt?`Publicado: ${formatDate(i.officialPublishedAt)}`:'Fecha oficial de publicación no disponible';}
const GRAPHABLE_IDS=new Set(['tasa-paro-epa','pib-tasa-interanual','pib-real','pib-real-per-capita','inversion','tasa-empleo','tasa-temporalidad','ipc-general','coste-salarial-real','vivienda','deuda-publica','arope','deficit-publico','salario-medio','gini']);

function trendFor(_i:Indicator){return {tone:'neutral',label:''};}

function changedInLatestUpdate(i:Indicator,snapshotDate:string){const obs=i.observations||[];if(obs.length<2)return false;const latest=obs[obs.length-1],previous=obs[obs.length-2];if(latest.value===previous.value||!latest.publishedAt)return false;const age=(Date.parse(snapshotDate)-Date.parse(latest.publishedAt))/86400000;return age>=0&&age<7;}
const ANNUAL_GRAPH_IDS=new Set(['tasa-paro-epa','pib-tasa-interanual','pib-real','pib-real-per-capita','inversion','tasa-empleo','tasa-temporalidad']);
function historyFor(i:Indicator):Observation[]{
  const observations=i.observations||[];
  if(!ANNUAL_GRAPH_IDS.has(i.id))return observations;
  const annual=new Map<string,Observation>();
  for(const observation of observations){
    if(/^\d{4}$/.test(String(observation.period)))annual.set(String(observation.period),observation);
  }
  return [...annual.values()].sort((a,b)=>Number(a.period)-Number(b.period));
}

function iconFor(id:string){const icons:Record<string,string>={'produccion-industrial':'🏭',afiliacion:'👥','paro-registrado':'🧑‍💼','tasa-paro-epa':'📉','pib-tasa-interanual':'📊','ipc-general':'🛒','coste-salarial-real':'💶',vivienda:'🏠','deuda-publica':'🏛️','comercio-minorista':'🛍️','pension-jubilacion-media':'👵','pension-media':'💳',smi:'💰',arope:'🤝','productividad-hora':'⚙️','deficit-publico':'📚','salario-medio':'💼',gini:'⚖️','pensionistas-total':'👨‍👩‍👧‍👦','coste-pensiones-mensual':'🧾'};return icons[id]||'📈';}
function observationDate(period:string){const y=period.match(/(\d{4})/);if(!y)return 0;const m=period.match(/(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)/i);const months=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];return Number(y[1])*12+(m?months.indexOf(m[1].toLowerCase()):0);}
function governmentFor(period:string){const d=observationDate(period);if(d<2004*12+3)return 'PP';if(d<2011*12+11)return 'PSOE';if(d<2018*12+5)return 'PP';return 'PSOE';}
function shortPeriod(period:string){const match=period.match(/(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s+de\s+(\d{4})/i);if(!match)return period;const months=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];return `${String(months.indexOf(match[1].toLowerCase())+1).padStart(2,'0')}/${match[2].slice(-2)}`;}
function LineChart({observations}:{observations:Observation[]}){const host=useRef<HTMLDivElement|null>(null);const [selected,setSelected]=useState<number|null>(null);useEffect(()=>{if(!host.current)return;const chart=echarts.init(host.current);const labels=observations.map(o=>shortPeriod(o.period));const values=observations.map(o=>o.value);const governments=observations.map(o=>governmentFor(o.period));const ppValues=observations.map((o,i)=>governments[i]==='PP'||governments[i-1]==='PP'?values[i]:null);const psoeValues=observations.map((o,i)=>governments[i]==='PSOE'||governments[i-1]==='PSOE'?values[i]:null);chart.setOption({animation:true,grid:{left:48,right:18,top:18,bottom:42},tooltip:{trigger:'axis',confine:true,backgroundColor:'#173c31',borderWidth:0,textStyle:{color:'#fff'},formatter:(params:any)=>{const p=Array.isArray(params)?params[0]:params;const o=observations[p.dataIndex];return '<strong>'+shortPeriod(o.period)+'</strong><br/>'+formatNumber(o.value);}},xAxis:{type:'category',data:labels,boundaryGap:false,axisLabel:{color:'#526b60',fontSize:12},axisLine:{lineStyle:{color:'#b8cec3'}},splitLine:{show:true,lineStyle:{color:'#dbe8e0',type:'dashed'}}},yAxis:{type:'value',scale:true,axisLabel:{color:'#526b60',fontSize:12,formatter:(v:number)=>formatNumber(v)},splitLine:{lineStyle:{color:'#dbe8e0',type:'dashed'}}},dataZoom:[{type:'inside',start:0,end:100,zoomLock:false,moveOnMouseMove:true,moveOnMouseWheel:false,zoomOnMouseWheel:false}],series:[{name:'PP',type:'line',data:ppValues,connectNulls:false,smooth:false,symbol:'none',lineStyle:{width:3,color:'#1c5aa6'},itemStyle:{color:'#1c5aa6'}},{name:'PSOE',type:'line',data:psoeValues,connectNulls:false,smooth:false,symbol:'none',lineStyle:{width:3,color:'#c43d4b'},itemStyle:{color:'#c43d4b'}}]});chart.on('click',(event:any)=>{if(typeof event.dataIndex==='number')setSelected(event.dataIndex)});const resize=()=>chart.resize();window.addEventListener('resize',resize);return()=>{window.removeEventListener('resize',resize);chart.dispose();};},[observations]);return <div className="indicatorChartEcharts"><div ref={host} style={{width:'100%',height:260}}/>{selected!==null&&<div className="chartPointDetails" role="status"><strong>{shortPeriod(observations[selected].period)}</strong><span>{formatNumber(observations[selected].value)}</span></div>}</div>}

export default function IndicadoresSocioeconomicos(props:{authorized?:boolean}){
 const authorized=Boolean(props.authorized);
 const [data,setData]=useState<Dataset|null>(null);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [refreshing,setRefreshing]=useState(false);
 const [refreshKey,setRefreshKey]=useState('');
 const [showRefreshKey,setShowRefreshKey]=useState(false);
 const [historyOpen,setHistoryOpen]=useState<Record<string,boolean>>({});
 const [dataOpen,setDataOpen]=useState<Record<string,boolean>>({});
 const refreshIndicators=async()=>{setRefreshing(true);setNotice('Solicitando actualización de indicadores…');try{const response=await fetch('./api/refresh-indicators',{method:'POST',credentials:'include',headers:{'content-type':'application/json'}});const body=await response.json().catch(()=>({}));if(!response.ok)throw new Error(body.error||'No se pudo iniciar la actualización');setNotice('Actualización iniciada en GitHub. La web conservará los últimos datos válidos hasta que termine.');}catch(error){setNotice(error instanceof Error?error.message:'No se pudo iniciar la actualización');}finally{setRefreshing(false);}};
 useEffect(()=>{fetch('./data/socioeconomic-indicators.json?'+Date.now(),{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(setData).catch(()=>setError('No se pudo cargar la fotografía inicial de indicadores.'))},[]);
 const groups=useMemo(()=>data?[...new Set(data.indicators.map(i=>i.group))]:[],[data]);
 const changedIndicators=useMemo(()=>data?data.indicators.filter(i=>changedInLatestUpdate(i,data.snapshotDate)):[],[data]);
 if(error)return <section className="indicatorsPanel"><p className="trackingNotice">{error}</p></section>;
 if(!data)return <section className="indicatorsPanel"><p>Cargando indicadores…</p></section>;
 return <section className="indicatorsPanel" aria-label="Evolución socioeconómica de España">
  <div className="sectionHead indicatorsSectionHead"><h2>Evolución socioeconómica de España</h2><p className="indicatorLastUpdate">Datos actualizados por última vez: <strong>{formatDate(data.snapshotDate)}</strong></p></div>
  {authorized&&<div className="indicatorToolbar"><button type="button" onClick={refreshIndicators} disabled={refreshing}>{refreshing?'SOLICITANDO…':'ACTUALIZAR INDICADORES'}</button></div>}
  {authorized&&notice&&<p className="indicatorNotice" role="status">{notice}</p>}
  {authorized&&changedIndicators.length>0&&<div className="indicatorChanges" role="status"><strong>Han cambiado en la última actualización:</strong><span>{changedIndicators.map(i=>i.name).join(' · ')}</span></div>}
  <div className="indicatorGroups">{groups.map(group=><section className="indicatorGroup" key={group}><h3>{group}</h3><div className="indicatorGrid">{data.indicators.filter(i=>i.group===group).map(i=><article className={`indicatorCard${changedInLatestUpdate(i,data.snapshotDate)?' indicatorCard--changed':''}`} key={i.id}><div className="indicatorCardTop"><span>{i.frequency}</span></div><h4><span className="indicatorIcon" aria-hidden="true">{iconFor(i.id)}</span> {i.name}{changedInLatestUpdate(i,data.snapshotDate)&&<span className="indicatorChangedBadge">Actualizado</span>}</h4><strong className={`indicatorValue indicatorValue--${trendFor(i).tone}`}>{i.value===null?'Pendiente de fuente oficial':formatNumber(i.value)}</strong>{(()=>{const trend=trendFor(i);return trend.label&&<p className={`indicatorTrend indicatorTrend--${trend.tone}`}><span aria-hidden="true">●</span> {trend.label}</p>})()}<p>Unidad: {i.unit}{i.period&&<> · Periodo: {i.period}</>}</p><p><strong>Frecuencia:</strong> {i.frequency}</p>{i.schedule&&<p><strong>Próxima ventana:</strong> {i.schedule.nextWindow}<br/><span>{i.schedule.scheduleNote}</span></p>}<p>{publicationLabel(i)}</p><details className="indicatorDescription"><summary>Cómo interpretarlo</summary><div><h5>Definición del indicador</h5><p>{i.description||'Este indicador ayuda a seguir la evolución socioeconómica.'}</p><h5>Interpretación del dato</h5><p>{i.interpretation||'Interpretación pendiente hasta disponer de un dato oficial validado.'}</p></div></details>{i.observations&&i.observations.length>1&&GRAPHABLE_IDS.has(i.id)&&<><button className="indicatorChartToggle" type="button" onClick={()=>setHistoryOpen(v=>({...v,[i.id]:!v[i.id]}))}><span aria-hidden="true">▥</span> {historyOpen[i.id]?'Ocultar gráfico':'Ver gráfico'} <span aria-hidden="true">{historyOpen[i.id]?'⌃':'⌄'}</span></button>{historyOpen[i.id]&&<><LineChart observations={historyFor(i)}/><button type="button" className="indicatorDataToggle" onClick={()=>setDataOpen(v=>({...v,[i.id]:!v[i.id]}))}>{dataOpen[i.id]?'OCULTAR DATOS':'VER DATOS'}</button>{dataOpen[i.id]&&<ul className="indicatorHistory">{historyFor(i).map((o,index)=><li key={o.period+o.publishedAt+index}>{o.period}: <strong>{formatNumber(o.value)}</strong>{o.provisional?' · provisional':''}</li>)}</ul>}</>}</>}<a className="indicatorSource" href={i.sourceUrl} target="_blank" rel="noreferrer">Fuente: {i.sourceName}</a></article>)}</div></section>)}</div>
 </section>;
}
