import fs from 'node:fs/promises';
const path='public/data/socioeconomic-indicators.json';
const data=JSON.parse(await fs.readFile(path,'utf8'));
const ipc=data.indicators.find(i=>i.id==='ipc-general');
const ipcRows=(ipc.observations||[]).filter(o=>/^\d{4}$/.test(o.period)).sort((a,b)=>a.period.localeCompare(b.period));
// Revalorización general anual publicada en las normas oficiales de cada ejercicio (BOE/Seguridad Social).
const rates=[2,2,2,2,2,2,2,2.6,2.4,2.4,1,0,1,1,0.25,0.25,0.25,0.25,1.7,1.6,0.9,0.9,2.5,8.5,3.8,2.8];
const comparison=ipcRows.slice(1).map((o,idx)=>({period:o.period,ipc:ipcRows[idx].value,pensionRevaluation:rates[idx+1]}));
const existing=data.indicators.find(i=>i.id==='ipc-pensiones-comparativa');
const indicator={id:'ipc-pensiones-comparativa',group:'Pensiones y protección social',name:'IPC y revalorización anual de las pensiones',unit:'%',frequency:'Anual',value:comparison.at(-1)?.pensionRevaluation??null,period:comparison.at(-1)?.period??null,status:'verified',sourceName:'INE · IPC / BOE · normas anuales de revalorización',sourceUrl:'https://www.seg-social.es/wps/portal/wss/internet/Pensionistas/Revalorizacion/30431',description:'Compara la variación anual del IPC general con la revalorización general aplicada a las pensiones contributivas.',interpretation:'Permite observar si la revalorización anual quedó por encima, por debajo o igual que la variación anual del IPC. No atribuye causalidad a un gobierno.',comparison,observations:comparison.map(r=>({period:r.period,value:r.pensionRevaluation,officialPublishedAt:`${r.period}-01-01`}))};
data.indicators=data.indicators.filter(i=>i.id!=='ipc-pensiones-comparativa'); data.indicators.push(indicator); await fs.writeFile(path,JSON.stringify(data,null,2)+'\n');
