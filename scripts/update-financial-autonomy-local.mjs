import fs from "node:fs";
const path = "public/data/socioeconomic-indicators.json";
const data = JSON.parse(fs.readFileSync(path, "utf8"));
const item = data.indicators.find((i) => i.id === "equilibrio-financiero-seguridad-social");
if (!item) throw new Error("No existe la ficha financiera");
item.name = "Autonomía financiera de la Seguridad Social";
item.unit = "porcentaje (%)";
item.description = "Porcentaje del gasto no financiero que puede cubrirse con ingresos propios, excluyendo las transferencias estatales.";
item.interpretation = "La autonomía financiera se calcula excluyendo las transferencias del Estado. Una mayor dependencia no implica necesariamente menor eficiencia: también puede responder a cambios legales y a obligaciones que se financian mediante impuestos.";
for (const o of item.observations || []) {
  o.autonomyPct = ((o.income - o.transfers) / o.expenses) * 100;
  o.uncoveredPct = 100 - o.autonomyPct;
  o.dependencePct = (o.transfers / o.income) * 100;
  o.contributionCoveragePct = (o.contributions / o.expenses) * 100;
  o.contributionSharePct = (o.contributions / o.income) * 100;
  o.otherIncome = o.income - o.contributions - o.transfers;
  o.otherIncomeSharePct = (o.otherIncome / o.income) * 100;
}
fs.writeFileSync(path, JSON.stringify(data, null, 2) + "\n");
