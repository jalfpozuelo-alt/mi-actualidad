import fs from 'node:fs/promises';
const path='public/data/socioeconomic-indicators.json';
const data=JSON.parse(await fs.readFile(path,'utf8'));
const verified={
  'pib-tasa-interanual':{date:'2026-10-30',url:'https://www.ine.es/dyngs/Prensa/avCNTR3T26.htm',note:'Nota de prensa CNTR: tercer trimestre 2026, avance.'},
  'pib-real':{date:'2026-10-30',url:'https://www.ine.es/dyngs/Prensa/avCNTR3T26.htm',note:'Nota de prensa CNTR: tercer trimestre 2026, avance.'},
  'tasa-paro-epa':{date:'2026-10-27',url:'https://www.ine.es/dyngs/Prensa/EPA3T26.htm',note:'Nota de prensa EPA: tercer trimestre 2026.'},
  'tasa-empleo':{date:'2026-10-27',url:'https://www.ine.es/dyngs/Prensa/EPA3T26.htm',note:'La EPA publica el trimestre de referencia y sus tasas de empleo.'},
  'tasa-temporalidad':{date:'2026-10-27',url:'https://www.ine.es/dyngs/Prensa/EPA3T26.htm',note:'La EPA publica el trimestre de referencia y la temporalidad.'}
};
for(const i of data.indicators){
  const v=verified[i.id];
  if(v){i.officialPublishedAt=v.date;i.publicationEvidenceUrl=v.url;i.publicationEvidenceNote=v.note;}
  else if(i.officialPublishedAt) i.publicationEvidenceUrl=i.publicationEvidenceUrl||i.sourceUrl;
}
await fs.writeFile(path,JSON.stringify(data,null,2)+'\n');
