import fs from "node:fs";
const path="public/data/socioeconomic-indicators.json"; const d=JSON.parse(fs.readFileSync(path)); const i=d.indicators.find(x=>x.id==="equilibrio-financiero-seguridad-social");
const rows=[
  [2019,141300.16563,158013.98452,124254.90796,15687.36020],
  [2020,156859.45053,172203.82073,119952.25319,35847.42374],
  [2021,169060.56653,180307.59847,131856.51103,36158.91160],
  [2022,178197.11489,187930.61258,140247.67987,36581.81864],
  [2023,195298.33454,203717.50475,154399.60275,39345.31901],
  [2024,210673.71998,226476.02290,165577.06530,43134.69297],
];
const annual=rows.map(([year,income,expenses,contributions,transfers])=>({period:String(year),value:(income-expenses),income,expenses,contributions,transfers,provisional:false,officialPublishedAt:`${year+1}-01-01`,autonomyPct:(income-transfers)/expenses*100,dependencePct:transfers/income*100,contributionCoveragePct:contributions/expenses*100,source:"Seguridad Social · cuadros C4.4/C10.4"}));
i.observations=[...annual,i.observations.find(o=>o.period.startsWith("Enero"))].filter(Boolean); i.historicalCoverage={first:"2019",last:"2024",observations:annual.length,source:"C4.4 y C10.4, liquidaciones consolidadas"}; fs.writeFileSync(path,JSON.stringify(d,null,2)+"\n");
