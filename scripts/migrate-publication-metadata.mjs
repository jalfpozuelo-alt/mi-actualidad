import fs from 'node:fs/promises';
const path='public/data/socioeconomic-indicators.json';
const data=JSON.parse(await fs.readFile(path,'utf8'));
const ingestionDates=new Set(['2026-12-16','2026-12-18']);
for(const indicator of data.indicators){
  const legacy=indicator.publishedAt;
  if(!indicator.officialPublishedAt && legacy && !ingestionDates.has(legacy)) indicator.officialPublishedAt=legacy;
  indicator.ingestedAt=indicator.ingestedAt||data.snapshotDate||new Date().toISOString().slice(0,10);
  for(const obs of indicator.observations||[]){
    obs.ingestedAt=obs.ingestedAt||obs.publishedAt||indicator.ingestedAt;
    if(!obs.officialPublishedAt && obs.publishedAt && !ingestionDates.has(obs.publishedAt)) obs.officialPublishedAt=obs.publishedAt;
  }
}
await fs.writeFile(path,JSON.stringify({...data,metadataPolicy:{officialPublishedAt:'Solo fecha oficial verificable; si no consta, null',ingestedAt:'Fecha de incorporación interna, nunca se presenta como fecha oficial'}},null,2)+'\n');
