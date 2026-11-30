import {useEffect,useMemo,useState} from 'react';

type Observation={period:string;value:number;publishedAt:string;provisional?:boolean};
type Schedule={nextReference:string;nextWindow:string;scheduleNote:string};
type Indicator={id:string;group:string;name:string;unit:string;frequency:string;value:number|null;previousValue:number|null;status:string;period?:string;publishedAt?:string;observations?:Observation[];schedule?:Schedule;sourceName:string;sourceUrl:string};
type Dataset={snapshotDate:string;referenceLabel:string;indicators:Indicator[]};

export default function IndicadoresSocioeconomicos(){
 const [data,setData]=useState<Dataset|null>(null);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [period,setPeriod]=useState('desde-inicio');
 const [historyOpen,setHistoryOpen]=useState<Record<string,boolean>>({});
 useEffect(()=>{fetch('./data/socioeconomic-indicators.json?'+Date.now(),{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(setData).catch(()=>setError('No se pudo cargar la fotografía inicial de indicadores.'))},[]);
 const groups=useMemo(()=>data?[...new Set(data.indicators.map(i=>i.group))]:[],[data]);
 if(error)return <section className="indicatorsPanel"><p className="trackingNotice">{error}</p></section>;
 if(!data)return <section className="indicatorsPanel"><p>Cargando indicadores…</p></section>;
 return <section className="indicatorsPanel" aria-label="Evolución socioeconómica de España">
  <div className="sectionHead"><p className="kicker">SEGUIMIENTO AL GOBIERNO</p><h2>Evolución socioeconómica de España</h2><p>{data.referenceLabel}. Las cifras se incorporarán desde fuentes oficiales verificadas.</p></div>
  <div className="indicatorToolbar"><button type="button" onClick={()=>setNotice('La actualización protegida se habilitará al conectar las fuentes oficiales.')}>ACTUALIZAR INDICADORES</button><label>Periodo<select value={period} onChange={e=>setPeriod(e.target.value)}><option value="desde-inicio">Desde la fotografía inicial</option><option value="1">Último año</option><option value="5">Últimos 5 años</option><option value="todo">Toda la serie disponible</option></select></label></div>
  {notice&&<p className="indicatorNotice" role="status">{notice}</p>}
  <div className="indicatorGroups">{groups.map(group=><section className="indicatorGroup" key={group}><h3>{group}</h3><div className="indicatorGrid">{data.indicators.filter(i=>i.group===group).map(i=><article className="indicatorCard" key={i.id}><div className="indicatorCardTop"><span>{i.frequency}</span><span className="indicatorPending">Inicial</span></div><h4>{i.name}</h4><strong>{i.value===null?'Pendiente de fuente oficial':i.value}</strong><p>Unidad: {i.unit}{i.period&&<> · Periodo: {i.period}</>}</p><p><strong>Frecuencia:</strong> {i.frequency}</p>{i.schedule&&<p><strong>Próxima ventana:</strong> {i.schedule.nextWindow}<br/><span>{i.schedule.scheduleNote}</span></p>}<p>{i.publishedAt?`Publicado: ${i.publishedAt}`:'Sin dato oficial cargado todavía.'}</p>{i.observations&&<><button type="button" onClick={()=>setHistoryOpen(v=>({...v,[i.id]:!v[i.id]}))}>{historyOpen[i.id]?'OCULTAR HISTÓRICO':'VER HISTÓRICO'}</button>{historyOpen[i.id]&&<ul className="indicatorHistory">{i.observations.map(o=><li key={o.period}>{o.period}: <strong>{o.value}</strong>{o.provisional?' · provisional':''}</li>)}</ul>}</>}<a href={i.sourceUrl} target="_blank" rel="noreferrer">Fuente: {i.sourceName}</a></article>)}</div></section>)}</div>
 </section>;
}