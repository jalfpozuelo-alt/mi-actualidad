import fs from 'node:fs/promises';
const OUT='public/data/ipc.json';
const API='https://servicios.ine.es/wstempus/js/ES';
const sourceUrl='https://www.ine.es/dyngs/INEbase/es/operacion.htm?c=Estadistica_C&cid=1254736176802&menu=ultiDatos&idp=1254735976607';
const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
const REQUEST_TIMEOUT_MS=45_000;
const MAX_RETRIES=3;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function fetchJson(url,label='INE'){
  let lastError;
  for(let attempt=0;attempt<MAX_RETRIES;attempt++){
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),REQUEST_TIMEOUT_MS);
    try{
      const response=await fetch(url,{signal:controller.signal,headers:{accept:'application/json'}});
      if(!response.ok) throw new Error(`${label}: HTTP ${response.status}`);
      const text=await response.text();
      if(!text.trim()) throw new Error(`${label}: respuesta vacía`);
      return JSON.parse(text);
    }catch(error){
      lastError=error;
      if(attempt<MAX_RETRIES-1) await sleep(500*(2**attempt));
    }finally{clearTimeout(timer)}
  }
  throw new Error(`${label}: no disponible tras ${MAX_RETRIES} intentos (${lastError?.message||'error desconocido'})`);
}
const catalog=[];
for(let page=1;page<=10;page++){const rows=await fetchJson(`${API}/SERIES_OPERACION/IPC?page=${page}`,`catálogo IPC página ${page}`);if(!Array.isArray(rows)||!rows.length)break;catalog.push(...rows)}
const national=catalog.filter(x=>normalize(x.Nombre).startsWith('nacional.'));
const pick=regex=>national.filter(x=>regex.test(normalize(x.Nombre))).sort((a,b)=>a.Id-b.Id)[0]||null;
const groups=[['Alimentación y bebidas no alcohólicas','alimentos y bebidas no alcoholicas'],['Bebidas alcohólicas y tabaco','bebidas alcoholicas y tabaco'],['Vestido y calzado','vestido y calzado'],['Vivienda, agua, electricidad y gas','vivienda'],['Muebles y artículos del hogar','menaje'],['Sanidad','medicina'],['Transporte','transporte'],['Información y comunicaciones','comunicaciones'],['Ocio, deporte y cultura','ocio y cultura'],['Educación','ensenanza'],['Restaurantes y alojamiento','hoteles, cafes y restaurantes'],['Seguros y servicios financieros','otros bienes y servicios'],['Cuidado personal y otros servicios','otros bienes y servicios']];
const weights=[17.41,3.51,3.58,12.26,4.74,5.23,15.47,3.75,7.48,1.61,17.03,2.27,5.67];
const SUBWEIGHTS='https://servicios.ine.es/wstempus/js/es/DATOS_TABLA/76157?tip=AM';
const SUBVAR='https://servicios.ine.es/wstempus/js/es/DATOS_TABLA/76126?tip=AM';
const latestData=x=>Array.isArray(x?.Data)?x.Data.filter(d=>d?.Fecha).sort((a,b)=>new Date(b.Fecha)-new Date(a.Fecha))[0]:null;
const subgroupRows=async()=>{const [w,v]=await Promise.all([fetch(SUBWEIGHTS).then(r=>r.json()),fetch(SUBVAR).then(r=>r.json())]);const clean=n=>normalize(String(n||'').replace(/^(total nacional|nacional)\.\s*/i,'').replace(/variación anual\.?/i,'').replace(/índice\.?/i,'').replace(/ponderación\.?/i,'').replace(/\.$/,'').trim());const varsByCode=new Map(v.filter(x=>/Variación anual/i.test(x.Nombre||'')).map(x=>[x.MetaData?.find(m=>/ECOICOP/.test(m.T3_Variable))?.Codigo||'',x]));return w.filter(x=>x.Nombre!=='Total Nacional. Índice general. Ponderación.').map(x=>{const code=x.MetaData?.find(m=>/ECOICOP/.test(m.T3_Variable))?.Codigo||'';const hit=varsByCode.get(code)||v.find(y=>/Variación anual/i.test(y.Nombre||'')&&clean(y.Nombre)===clean(x.Nombre));const wd=latestData(x);const d=latestData(hit);return {code,name:x.Nombre.replace(/^Total Nacional\.\s*/,'').replace(/\s*Ponderación\.?\s*$/i,'').trim(),weight:wd?.Valor==null?null:Number(wd.Valor)/10,yearly:d?.Valor==null?null:Number(d.Valor),period:d?.Fecha?.slice(0,7)||null}})};
async function series(id){if(!id)return[];const json=await fetchJson(`${API}/DATOS_SERIE/${id}?date=20000101:`,`serie INE ${id}`);const data=(Array.isArray(json)?json[0]:json)?.Data||[];return data.map(x=>{const year=x.Anyo??x.anyo;const month=x.FK_Periodo??x.Periodo??x.periodo;return {period:year?`${year}-${String(month||'').padStart(2,'0')}`:String(x.Fecha??x.fecha??''),year:Number(year||0),value:Number(String(x.Valor??x.value??'').replace(',','.'))}}).filter(x=>x.period&&Number.isFinite(x.value));}
const latest=async item=>{const values=await series(item?.COD);return values.at(-1)||null};
const general={yearly:pick(/general\. variacion anual\.?$/),monthly:pick(/general\. variacion mensual\.?$/),ytd:pick(/general\. variacion en lo que va de ano\.?$/)};
const core=pick(/general sin alimentos no elaborados ni productos energeticos.*variacion anual/);
const gvRaw={yearly:await latest(general.yearly),monthly:await latest(general.monthly),ytd:await latest(general.ytd)};
const gv=Object.fromEntries(Object.entries(gvRaw).map(([key,row])=>[key,row&&row.year>=2025?row:null]));
async function pressSummary(){for(let back=0;back<4;back++){const d=new Date();d.setMonth(d.getMonth()-back);const mm=String(d.getMonth()+1).padStart(2,'0'),yy=String(d.getFullYear()).slice(-2);const r=await fetch(`https://www.ine.es/dyngs/Prensa/IPC${mm}${yy}.htm`);if(!r.ok)continue;const html=await r.text();const num=(re)=>{const m=html.match(re);return m?Number(m[1].replace(',','.')):null};const yearly=num(/tasa anual del Índice de Precios de Consumo \(IPC\) general[^%]{0,180}?([+-]?\d+(?:[,.]\d+)?)\s*%/i),monthly=num(/variaci[oó]n mensual del índice general[^%]{0,120}?([+-]?\d+(?:[,.]\d+)?)\s*%/i),core=num(/inflaci[oó]n subyacente[^%]{0,180}?([+-]?\d+(?:[,.]\d+)?)\s*%/i);if(yearly!==null||monthly!==null)return {month:`${d.getFullYear()}-${mm}`,yearly,monthly,core}}return null}
async function pressSummaryLatest(){
  const now=new Date();
  for(let back=0;back<4;back++){
    const d=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-back,1));
    const mm=String(d.getUTCMonth()+1).padStart(2,'0');
    const yy=String(d.getUTCFullYear()).slice(-2);
    for(const prefix of ['adIPC','IPC']){
      const url=`https://www.ine.es/dyngs/Prensa/${prefix}${mm}${yy}.htm`;
      const response=await fetch(url);
      if(!response.ok) continue;
      const html=await response.text();
      const num=(re)=>{const m=html.match(re);return m?Number(m[1].replace(',','.')):null};
      const yearly=num(/(?:inflación anual estimada|tasa anual del Índice de Precios de Consumo \(IPC\) general)[^%]{0,220}?([+-]?\d+(?:[,.]\d+)?)\s*%/i);
      const monthly=num(/variaci[oó]n mensual[^%]{0,180}?([+-]?\d+(?:[,.]\d+)?)\s*%/i);
      const core=num(/inflaci[oó]n subyacente[^%]{0,180}?([+-]?\d+(?:[,.]\d+)?)\s*%/i);
      if(yearly!==null||monthly!==null){
        const dateMatch=html.match(/(?:publicado|fecha de publicación|published)[^0-9]{0,40}(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/i);
        const textualDate=html.match(/(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s+de\s+(\d{4})/i);
        const monthNames=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
        const publishedAt=dateMatch?`${dateMatch[3]}-${String(dateMatch[2]).padStart(2,'0')}-${String(dateMatch[1]).padStart(2,'0')}`:textualDate?`${textualDate[3]}-${String(monthNames.indexOf(textualDate[2].toLowerCase())+1).padStart(2,'0')}-${String(textualDate[1]).padStart(2,'0')}`:null;
        return {month:`${d.getUTCFullYear()}-${mm}`,yearly,monthly,core,publishedAt,provisional:prefix==='adIPC'};
      }
    }
  }
  return null;
}
const press=await pressSummaryLatest();
const groupRows=[];
for(const [name,needle] of groups){const e=needle.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');const annual=pick(new RegExp(`${e}.*variacion anual`));const monthly=pick(new RegExp(`${e}.*variacion mensual`));const ytdSeries=pick(new RegExp(`${e}.*variacion en lo que va de ano`));const y=(await latest(ytdSeries))?.value??null;groupRows.push({name,weight:weights[groupRows.length],monthly:(await latest(monthly))?.value??null,yearly:(await latest(annual))?.value??null,ytd:y,contribution:y===null?null:Number((y*weights[groupRows.length]/100).toFixed(2))})}
const subs=await subgroupRows();
const officialTable=await fetch(SUBVAR).then(r=>r.json());
const officialGeneralAnnual=latestData(officialTable.find(x=>/^Nacional\. Índice general\. Variación anual/i.test(x.Nombre||'')));
const officialGeneralMonthly=latestData(officialTable.find(x=>/^Nacional\. Índice general\. Variación mensual/i.test(x.Nombre||'')));
const groupRowsWithSubs=groupRows.map((g,i)=>({...g,subgroups:subs.filter(s=>s.code.startsWith(String(i+1).padStart(2,'0')+'.'))}));
const latestSubPeriod=groupRowsWithSubs.flatMap(group=>group.subgroups??[]).map(row=>row.period).filter(Boolean).sort().at(-1)||null;
const result={updatedAt:new Date().toISOString().slice(0,10),latestMonth:press?.month||latestSubPeriod||officialGeneralAnnual?.Fecha?.slice(0,7)||null,general:{yearly:press?.yearly??officialGeneralAnnual?.Valor??null,monthly:press?.monthly??officialGeneralMonthly?.Valor??null,ytd:null},core:press?.core??(await latest(core))?.value??null,groups:groupRowsWithSubs,sourceName:'INE · Índice de precios de consumo',sourceUrl,available:Boolean(press||officialGeneralAnnual||officialGeneralMonthly),provisional:Boolean(press?.provisional),officialPublishedAt:press?.publishedAt??null,note:press?.provisional?'Indicador adelantado del INE; los desgloses detallados permanecen en la última tabla definitiva disponible.':'Subgrupos, ponderaciones y general descargados de las tablas vigentes 76157 y 76126 del INE.'};
await fs.writeFile(OUT,JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({catalog:national.length,available:result.available,groups:groupRows.filter(x=>x.yearly!==null).length,latestMonth:result.latestMonth},null,2));
