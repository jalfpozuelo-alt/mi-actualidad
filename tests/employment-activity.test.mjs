import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const data=JSON.parse(fs.readFileSync('public/data/socioeconomic-indicators.json','utf8'));
const byId=id=>data.indicators.find(i=>i.id===id);
const annual=i=>(i.observations||[]).filter(o=>/^\d{4}$/.test(o.period));

test('empleo contiene las cinco series acordadas',()=>{
  assert.deepEqual(data.indicators.filter(i=>i.group==='Empleo').map(i=>i.id),['afiliacion','paro-registrado','tasa-paro-epa','tasa-empleo','tasa-temporalidad']);
});
test('actividad económica contiene cuatro series y retira las obsoletas',()=>{
  assert.deepEqual(data.indicators.filter(i=>i.group==='Actividad económica').map(i=>i.id),['pib-tasa-interanual','pib-real','pib-real-per-capita','inversion']);
});
test('las series nuevas tienen históricos anuales separados',()=>{
  for(const id of ['tasa-empleo','tasa-temporalidad','pib-real','pib-real-per-capita','inversion'])assert.ok(annual(byId(id)).length>0,id);
});
test('la tasa de empleo usa España, 20-64 y empleo total',()=>{
  const q=byId('tasa-empleo').query; assert.match(q.definition,/20–64/); assert.match(q.dataset,/lfsi_emp_q/);
});
test('la temporalidad identifica contratos temporales y no parcialidad',()=>{
  const q=byId('tasa-temporalidad').query; assert.match(q.definition,/asalariados/); assert.match(q.dataset,/lfsi_pt_q/);
});
test('todos los indicadores tienen definición e interpretación específicas',()=>{
  for(const i of data.indicators){
    assert.ok(i.description&&i.description.length>40,i.id);
    assert.ok(i.interpretation&&i.interpretation.length>40,i.id);
    assert.doesNotMatch(`${i.description} ${i.interpretation}`,/Mejora frente a|Empeora frente a|Sin cambios frente a/);
  }
});
test('los históricos destinados a gráficos solo contienen ejercicios completos',()=>{
  for(const id of ['tasa-paro-epa','pib-tasa-interanual','pib-real','pib-real-per-capita','inversion','tasa-empleo','tasa-temporalidad']){
    assert.ok(annual(byId(id)).every(o=>/^\d{4}$/.test(o.period)),id);
  }
});
