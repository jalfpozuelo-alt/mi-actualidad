import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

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
test('la actualización manual está protegida y permanece en la rama de pruebas',()=>{
  const component=fs.readFileSync(path.join('src','IndicadoresSocioeconomicos.tsx'),'utf8');
  const endpoint=fs.readFileSync(path.join('api','refresh-indicators.ts'),'utf8');
  const workflow=fs.readFileSync(path.join('.github','workflows','indicators.yml'),'utf8');
  assert.match(component,/ACTUALIZAR INDICADORES/);
  assert.match(endpoint,/validSession/);
  assert.match(endpoint,/codex\/employment-activity-preview/);
  assert.match(workflow,/origin codex\/employment-activity-preview/);
});
test('AROPE, déficit y Gini usan series estructuradas oficiales con histórico',()=>{
  const a=byId('arope'),d=byId('deficit-publico'),g=byId('gini');
  assert.equal(a.query.provider,'Eurostat'); assert.equal(a.query.dataset,'ilc_peps01n'); assert.ok(annual(a).length>=10);
  assert.equal(d.query.provider,'Eurostat'); assert.equal(d.query.dataset,'gov_10dd_edpt1'); assert.ok(annual(d).length>=20);
  assert.equal(g.query.provider,'Eurostat'); assert.equal(g.query.dataset,'ilc_di12'); assert.ok(annual(g).length>=15);
});
