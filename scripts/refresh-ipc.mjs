import fs from 'node:fs/promises';
const OUT='public/data/ipc.json';
const API='https://servicios.ine.es/wstempus/js/ES';
const sourceUrl='https://www.ine.es/dyngs/INEbase/es/operacion.htm?c=Estadistica_C&cid=1254736176802&menu=ultiDatos&idp=1254735976607';
const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
const catalog=[];
for(let page=1;page<=10;page++){const r=await fetch(`${API}/SERIES_OPERACION/IPC?page=${page}`);if(!r.ok)break;const rows=await r.json();if(!Array.isArray(rows)||!rows.length)break;catalog.push(...rows)}
const national=catalog.filter(x=>normalize(x.Nombre).startsWith('nacional.'));
const pick=regex=>national.filter(x=>regex.test(normalize(x.Nombre))).sort((a,b)=>a.Id-b.Id)[0]||null;
const groups=[['Alimentación y bebidas no alcohólicas','alimentos y bebidas no alcoholicas'],['Bebidas alcohólicas y tabaco','bebidas alcoholicas y tabaco'],['Vestido y calzado','vestido y calzado'],['Vivienda, agua, electricidad y gas','vivienda'],['Muebles y artículos del hogar','menaje'],['Sanidad','medicina'],['Transporte','transporte'],['Información y comunicaciones','comunicaciones'],['Ocio, deporte y cultura','ocio y cultura'],['Educación','ensenanza'],['Restaurantes y alojamiento','hoteles, cafes y restaurantes'],['Seguros y servicios financieros','otros bienes y servicios'],['Cuidado personal y otros servicios','otros bienes y servicios']];
const weights=[17.41,3.51,3.58,12.26,4.74,5.23,15.47,3.75,7.48,1.61,17.03,2.27,5.67];
const SUBWEIGHTS='https://servicios.ine.es/wstempus/js/es/DATOS_TABLA/76157?tip=AM';
const SUBVAR='https://servicios.ine.es/wstempus/js/es/DATOS_TABLA/76145?tip=AM';
const latestData=x=>Array.isArray(x?.Data)?x.Data.filter(d=>d?.Fecha).sort((a,b)=>new Date(b.Fecha)-new Date(a.Fecha))[0]:null;
const subgroupRows=async()=>{const [w,v]=await Promise.all([fetch(SUBWEIGHTS).then(r=>r.json()),fetch(SUBVAR).then(r=>r.json())]);const clean=n=>normalize(n.replace(/^total nacional\. /i,'').replace(/variación anual\.?/i,'').replace(/ponderación\.?/i,'').replace(/\.$/,'').trim());const vars=new Map(v.filter(x=>/Variación anual/.test(x.Nombre)).map(x=>[clean(x.Nombre),x]));return w.filter(x=>x.Nombre!=='Total Nacional. Índice general. Ponderación.').map(x=>{const key=clean(x.Nombre);const hit=vars.get(key);const d=latestData(hit),wd=latestData(x);const code=x.MetaData?.find(m=>/ECOICOP/.test(m.T3_Variable))?.Codigo||'';return {code,name:x.Nombre.replace(/^Total Nacional\. /,'' ).replace(/\s*Ponderación\.?\s*$/i,'').trim(),weight:wd?.Valor==null?null:Number(wd.Valor)/10,yearly:d?.Valor==null?null:Number(d.Valor)}})};
async function series(id){if(!id)return[];const r=await fetch(`${API}/DATOS_SERIE/${id}?date=20000101:`);if(!r.ok)throw new Error(`INE ${id}: ${r.status}`);const json=await r.json();const data=(Array.isArray(json)?json[0]:json)?.Data||[];return data.map(x=>{const year=x.Anyo??x.anyo;const month=x.FK_Periodo??x.Periodo??x.periodo;return {period:year?`${year}-${String(month||'').padStart(2,'0')}`:String(x.Fecha??x.fecha??''),year:Number(year||0),value:Number(String(x.Valor??x.value??'').replace(',','.'))}}).filter(x=>x.period&&Number.isFinite(x.value));}
const latest=async item=>{const values=await series(item?.COD);return values.at(-1)||null};
const general={yearly:pick(/general\. variacion anual\.?$/),monthly:pick(/general\. variacion mensual\.?$/),ytd:pick(/general\. variacion en lo que va de ano\.?$/)};
const core=pick(/general sin alimentos no elaborados ni productos energeticos.*variacion anual/);
const gvRaw={yearly:await latest(general.yearly),monthly:await latest(general.monthly),ytd:await latest(general.ytd)};
const gv=Object.fromEntries(Object.entries(gvRaw).map(([key,row])=>[key,row&&row.year>=2025?row:null]));
async function pressSummary(){for(let back=0;back<4;back++){const d=new Date();d.setMonth(d.getMonth()-back);const mm=String(d.getMonth()+1).padStart(2,'0'),yy=String(d.getFullYear()).slice(-2);const r=await fetch(`https://www.ine.es/dyngs/Prensa/IPC${mm}${yy}.htm`);if(!r.ok)continue;const html=await r.text();const num=(re)=>{const m=html.match(re);return m?Number(m[1].replace(',','.')):null};const yearly=num(/tasa anual del Índice de Precios de Consumo \(IPC\) general[^%]{0,180}?([+-]?\d+(?:[,.]\d+)?)\s*%/i),monthly=num(/variaci[oó]n mensual del índice general[^%]{0,120}?([+-]?\d+(?:[,.]\d+)?)\s*%/i),core=num(/inflaci[oó]n subyacente[^%]{0,180}?([+-]?\d+(?:[,.]\d+)?)\s*%/i);if(yearly!==null||monthly!==null)return {month:`${d.getFullYear()}-${mm}`,yearly,monthly,core}}return null}
const press=await pressSummary();
if(press){gv.yearly=press.yearly!==null?{period:press.month,year:Number(press.month.slice(0,4)),value:press.yearly}:gv.yearly;gv.monthly=press.monthly!==null?{period:press.month,year:Number(press.month.slice(0,4)),value:press.monthly}:gv.monthly}
const groupRows=[];
for(const [name,needle] of groups){const e=needle.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');const annual=pick(new RegExp(`${e}.*variacion anual`));const monthly=pick(new RegExp(`${e}.*variacion mensual`));const ytdSeries=pick(new RegExp(`${e}.*variacion en lo que va de ano`));const y=(await latest(ytdSeries))?.value??null;groupRows.push({name,weight:weights[groupRows.length],monthly:(await latest(monthly))?.value??null,yearly:(await latest(annual))?.value??null,ytd:y,contribution:y===null?null:Number((y*weights[groupRows.length]/100).toFixed(2))})}
const subs=await subgroupRows();
const groupRowsWithSubs=groupRows.map((g,i)=>({...g,subgroups:subs.filter(s=>s.code.startsWith(String(i+1).padStart(2,'0')+'.'))}));
const result={updatedAt:new Date().toISOString().slice(0,10),latestMonth:gv.yearly?.period||press?.month||null,general:{yearly:gv.yearly?.value??null,monthly:gv.monthly?.value??null,ytd:gv.ytd?.value??null},core:press?.core??(await latest(core))?.value??null,groups:groupRowsWithSubs,sourceName:'INE · Índice de precios de consumo',sourceUrl,available:Boolean(gv.yearly||gv.monthly),note:'Subgrupos y ponderaciones descargados de las tablas vigentes 76157 y 76145 del INE.'};
await fs.writeFile(OUT,JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({catalog:national.length,available:result.available,groups:groupRows.filter(x=>x.yearly!==null).length,latestMonth:result.latestMonth},null,2));

