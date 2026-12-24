import {useEffect,useMemo,useState} from 'react';
import './ipc.css';

type Subgroup={name:string;weight:number|null;yearly:number|null};
type Group={name:string;weight:number|null;yearly:number|null;contribution:number|null;subgroups?:Subgroup[]};
type Data={latestMonth:string|null;general:{yearly:number|null};groups:Group[];sourceName:string;sourceUrl:string;updatedAt:string|null};
const isData=(value:unknown):value is Data=>{if(!value||typeof value!=='object')return false;const candidate=value as Partial<Data>;return Boolean(candidate.general&&typeof candidate.general==='object'&&Array.isArray(candidate.groups))};
const nf=new Intl.NumberFormat('es-ES',{maximumFractionDigits:2});
const fmt=(n:number|null)=>n==null?'No disponible':`${nf.format(n)} %`;
const monthNames=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const monthLabel=(value:string|null)=>{if(!value)return 'el último periodo publicado';const [year,month]=value.split('-');const index=Number(month)-1;return index>=0&&index<12?`${monthNames[index]} de ${year}`:value};

export default function IPC(){
  const [data,setData]=useState<Data|null>(null);
  const [loadError,setLoadError]=useState('');
  const [open,setOpen]=useState<string|null>(null);
  useEffect(()=>{fetch('./data/ipc.json?'+Date.now(),{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error(`HTTP ${r.status}`);return r.json()}).then(value=>{if(!isData(value))throw new Error('El JSON del IPC no tiene la estructura esperada');setData(value);setLoadError('')}).catch(error=>{setData(null);setLoadError(error instanceof Error?error.message:'No se pudo cargar el IPC')})},[]);
  const rows=useMemo(()=>{
    if(!data)return [];
    const raw=data.groups.map(g=>({...g,contribution:g.weight!=null&&g.yearly!=null?g.weight*g.yearly/100:null}));
    const total=raw.reduce((s,g)=>s+(g.contribution??0),0); const target=data.general.yearly;
    const scale=target!=null&&total?target/total:1;
    return raw.map(g=>({...g,contribution:g.contribution==null?null:g.contribution*scale})).sort((a,b)=>(b.weight??-1)-(a.weight??-1));
  },[data]);
  if(!data)return <section className="ipcPanel"><p>{loadError?`No se pudo cargar el IPC: ${loadError}`:'Cargando IPC…'}</p></section>;
  const latestLabel=monthLabel(data.latestMonth);
  const latestValue=fmt(data.general.yearly);
  return <section className="ipcPanel">
    <div className="ipcHero"><p className="kicker">IPC · ECONOMÍA PERSONAL</p><h1>¿Cómo está subiendo el IPC?</h1><p>El Índice de Precios de Consumo mide cómo cambia el coste de una cesta representativa de bienes y servicios.</p></div>
    <div className="ipcSummary">
      <article className="ipcCard"><span>Último mes publicado</span><strong>{data.latestMonth||'No disponible'}</strong></article>
      <article className="ipcCard"><span>IPC general interanual</span><strong>{fmt(data.general.yearly)}</strong></article>
    </div>
    <details className="ipcExplain"><summary>Cómo interpretarlo</summary><p>El último dato publicado corresponde a ${latestLabel} y muestra una variación interanual del ${latestValue}. Esto significa que la cesta media de consumo cuesta ese porcentaje más que doce meses antes; no significa que todos los productos hayan subido igual.</p><p>La tabla desglosa ese resultado: el peso indica la importancia de cada grupo en la cesta y la aportación expresa cuántos puntos porcentuales suma o resta al IPC general. Por redondeos, la suma puede variar alguna centésima.</p></details>
    <div className="ipcTableWrap"><table className="ipcTable"><caption>Desglose interanual del IPC</caption><thead><tr><th>Grupo o subgrupo</th><th>Peso</th><th>Variación<br/>interanual</th><th>Aportación<br/>(p.p.)</th></tr></thead><tbody>{rows.map(g=><>{<tr key={g.name} className="ipcGroup" onClick={()=>g.subgroups?.length&&setOpen(open===g.name?null:g.name)}><th scope="row">{g.subgroups?.length?'▸ ':''}{g.name}</th><td>{g.weight==null?'No disponible':fmt(g.weight)}</td><td>{fmt(g.yearly)}</td><td>{fmt(g.contribution)}</td></tr>}{open===g.name&&g.subgroups?.map(s=><tr className="ipcSubgroup" key={`${g.name}-${s.name}`}><th scope="row">{s.name}</th><td>{s.weight==null?'No disponible':fmt(s.weight)}</td><td>{fmt(s.yearly)}</td><td></td></tr>)}</>)}</tbody></table></div>
    <p className="ipcUpdate">Actualización automática tras cada publicación mensual del INE.</p><p className="ipcSource">Fuente: <a href={data.sourceUrl} target="_blank" rel="noreferrer">{data.sourceName}</a>. Actualizado: {data.updatedAt||'pendiente'}.</p>
  </section>;
}
