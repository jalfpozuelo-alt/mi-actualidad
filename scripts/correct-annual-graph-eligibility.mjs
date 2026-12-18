import fs from 'node:fs/promises';
const path='public/data/socioeconomic-indicators.json';
const data=JSON.parse(await fs.readFile(path,'utf8'));
for(const i of data.indicators){
  if(i.id==='tasa-paro-epa'||i.id==='pib-tasa-interanual'){
    // 2026 is not a complete annual exercise: retain it nowhere in the annual graph.
    i.observations=(i.observations||[]).filter(o=>!(o.period==='2026'&&i.id==='tasa-paro-epa'||o.period==='2026'&&i.id==='pib-tasa-interanual'));
  }
  if(i.id==='ipc-general') i.unit='% interanual';
  if(i.id==='vivienda') i.unit='% interanual';
  if(i.id==='inversion') i.frequency='Trimestral y anual';
}
await fs.writeFile(path,JSON.stringify(data,null,2)+'\n');
