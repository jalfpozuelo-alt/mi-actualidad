import {useEffect,useMemo,useState} from 'react';

type Observation={period:string;value:number;publishedAt:string;provisional?:boolean};
type Schedule={nextReference:string;nextWindow:string;scheduleNote:string};
type Indicator={id:string;group:string;name:string;unit:string;frequency:string;value:number|null;previousValue:number|null;status:string;period?:string;publishedAt?:string;observations?:Observation[];schedule?:Schedule;description?:string;interpretation?:string;sourceName:string;sourceUrl:string};
type Dataset={snapshotDate:string;referenceLabel:string;indicators:Indicator[]};

const esNumber=new Intl.NumberFormat('es-ES',{maximumFractionDigits:2});
function formatNumber(value:number){return esNumber.format(value);}
function formatDate(value:string){const parts=value.split('-');if(parts.length===3)return `${parts[2]}/${parts[1]}/${parts[0]}`;return value;}
function trendFor(i:Indicator){const obs=i.observations||[];if(obs.length<2)return {tone:'neutral',label:'Referencia inicial'};const first=obs[0].value,last=obs[obs.length-1].value;if(last===first)return {tone:'neutral',label:'Sin cambios'};const lowerIsBetter=['paro-registrado','tasa-paro-epa','ipc-general','coste-salarial-real','deuda-publica','deficit-publico','arope','vivienda'].includes(i.id);const improved=lowerIsBetter?last<first:last>first;return {tone:improved?'positive':'negative',label:improved?'Mejora frente a la foto inicial':'Empeora frente a la foto inicial'};}

function LineChart({observations}:{observations:Observation[]}){if(!observations.length)return <p>Aún no hay observaciones históricas.</p>;const vals=observations.map(o=>o.value);const min=Math.min(...vals),max=Math.max(...vals),span=max-min||1;const points=vals.length===1?`50,${100-((vals[0]-min)/span)*85-5}`:vals.map((v,i)=>`${(i/(vals.length-1))*100},${100-((v-min)/span)*85-5}`).join(' ');return <div className="indicatorChart"><svg viewBox="0 0 100 100" role="img" aria-label="Evolución histórica"><polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke"/><line x1="0" y1="95" x2="100" y2="95" stroke="currentColor" opacity=".2"/></svg><div className="chartLabels"><span>{observations[0].period}</span><span>{observations[observations.length-1].period}</span></div></div>}

export default function IndicadoresSocioeconomicos(){
 const [data,setData]=useState<Dataset|null>(null);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [historyOpen,setHistoryOpen]=useState<Record<string,boolean>>({});
 useEffect(()=>{fetch('./data/socioeconomic-indicators.json?'+Date.now(),{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(setData).catch(()=>setError('No se pudo cargar la fotografía inicial de indicadores.'))},[]);
 const groups=useMemo(()=>data?[...new Set(data.indicators.map(i=>i.group))]:[],[data]);
 if(error)return <section className="indicatorsPanel"><p className="trackingNotice">{error}</p></section>;
 if(!data)return <section className="indicatorsPanel"><p>Cargando indicadores…</p></section>;
 return <section className="indicatorsPanel" aria-label="Evolución socioeconómica de España">
  <div className="sectionHead"><p className="kicker">SEGUIMIENTO AL GOBIERNO</p><h2>Evolución socioeconómica de España</h2><p>{data.referenceLabel}. Las cifras se incorporarán desde fuentes oficiales verificadas.</p></div>
  <div className="indicatorToolbar"><button type="button" onClick={()=>setNotice('La actualización protegida se habilitará al conectar las fuentes oficiales.')}>ACTUALIZAR INDICADORES</button></div>
  {notice&&<p className="indicatorNotice" role="status">{notice}</p>}
  <div className="indicatorGroups">{groups.map(group=><section className="indicatorGroup" key={group}><h3>{group}</h3><div className="indicatorGrid">{data.indicators.filter(i=>i.group===group).map(i=><article className="indicatorCard" key={i.id}><div className="indicatorCardTop"><span>{i.frequency}</span><span className="indicatorPending">Inicial</span></div><h4>{i.name}</h4><strong>{i.value===null?'Pendiente de fuente oficial':formatNumber(i.value)}</strong>{(()=>{const trend=trendFor(i);return <p className={`indicatorTrend indicatorTrend--${trend.tone}`}><span aria-hidden="true">●</span> {trend.label}</p>})()}<p>Unidad: {i.unit}{i.period&&<> · Periodo: {i.period}</>}</p><p><strong>Frecuencia:</strong> {i.frequency}</p>{i.schedule&&<p><strong>Próxima ventana:</strong> {i.schedule.nextWindow}<br/><span>{i.schedule.scheduleNote}</span></p>}<p>{i.publishedAt?`Publicado: ${formatDate(i.publishedAt)}`:'Sin dato oficial cargado todavía.'}</p>{i.observations&&<><details className="indicatorDescription"><summary>Cómo interpretarlo</summary><div><p>{i.description||'Este indicador ayuda a seguir la evolución socioeconómica.'}</p>{i.interpretation&&<p>{i.interpretation}</p>}</div></details><button type="button" onClick={()=>setHistoryOpen(v=>({...v,[i.id]:!v[i.id]}))}>{historyOpen[i.id]?'OCULTAR HISTÓRICO':'VER HISTÓRICO'}</button>{historyOpen[i.id]&&<><LineChart observations={i.observations}/><ul className="indicatorHistory">{i.observations.map(o=><li key={o.period}>{o.period}: <strong>{formatNumber(o.value)}</strong>{o.provisional?' · provisional':''}</li>)}</ul></>}</>}<a href={i.sourceUrl} target="_blank" rel="noreferrer">Fuente: {i.sourceName}</a></article>)}</div></section>)}</div>
 </section>;
}