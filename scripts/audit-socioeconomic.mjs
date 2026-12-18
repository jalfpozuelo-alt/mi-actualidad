import fs from 'node:fs/promises';

const path='public/data/socioeconomic-indicators.json';
const data=JSON.parse(await fs.readFile(path,'utf8'));
const rows=data.indicators.map(i=>({
  id:i.id,name:i.name,value:i.value,unit:i.unit,period:i.period,frequency:i.frequency,
  officialPublishedAt:i.officialPublishedAt||null,
  sourceName:i.sourceName,sourceUrl:i.sourceUrl,
  seriesId:i.query?.seriesId||i.query?.dataset||null,
  firstAnnual:(i.observations||[]).filter(o=>/^\d{4}$/.test(String(o.period))).map(o=>o.period).sort()[0]||null,
  lastAnnual:(i.observations||[]).filter(o=>/^\d{4}$/.test(String(o.period))).map(o=>o.period).sort().at(-1)||null,
  annualObservations:(i.observations||[]).filter(o=>/^\d{4}$/.test(String(o.period))).length,
  graph:Boolean((i.observations||[]).length>1),
  historyStatus:(i.observations||[]).filter(o=>/^\d{4}$/.test(String(o.period))).length>1?'validado':'pendiente',
  limitation:(i.observations||[]).filter(o=>/^\d{4}$/.test(String(o.period))).length>1?null:'La fuente configurada no entrega una serie anual completa en la respuesta actual; requiere investigación documental específica antes de incorporarla.'
}));
await fs.writeFile('public/data/socioeconomic-audit.json',JSON.stringify({generatedAt:new Date().toISOString(),sourceSnapshot:data.snapshotDate,indicators:rows},null,2)+'\n');
console.log(JSON.stringify({total:rows.length,withHistory:rows.filter(r=>r.annualObservations>1).length,missingOfficialDates:rows.filter(r=>!r.officialPublishedAt).length},null,2));
