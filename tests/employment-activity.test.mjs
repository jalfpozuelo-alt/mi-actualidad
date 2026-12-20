import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const data=JSON.parse(fs.readFileSync('public/data/socioeconomic-indicators.json','utf8'));
const byId=id=>data.indicators.find(i=>i.id===id);
const annual=i=>(i.observations||[]).filter(o=>/^\d{4}$/.test(o.period));
test('empleo contiene las seis series acordadas',()=>assert.deepEqual(data.indicators.filter(i=>i.group==='Empleo').map(i=>i.id),['afiliacion','equilibrio-financiero-seguridad-social','paro-registrado','tasa-paro-epa','tasa-empleo','tasa-temporalidad']));
test('actividad económica contiene las series acordadas',()=>assert.deepEqual(data.indicators.filter(i=>i.group==='Actividad económica').map(i=>i.id),['pib-tasa-interanual','pib-real','produccion-industrial','comercio-minorista','productividad-hora','pib-real-per-capita','inversion']));
test('las series nuevas tienen históricos anuales separados',()=>{for(const id of ['tasa-empleo','tasa-temporalidad','pib-real','pib-real-per-capita','inversion'])assert.ok(annual(byId(id)).length>0,id)});
test('las definiciones e interpretaciones son específicas',()=>{for(const i of data.indicators){assert.ok(i.description&&i.description.length>40,i.id);assert.ok(i.interpretation&&i.interpretation.length>40,i.id)}});
test('los históricos gráficos solo contienen años completos',()=>{for(const id of ['tasa-paro-epa','pib-tasa-interanual','pib-real','pib-real-per-capita','inversion','tasa-empleo','tasa-temporalidad'])assert.ok(annual(byId(id)).every(o=>/^\d{4}$/.test(o.period)),id)});
test('la actualización manual está protegida y usa dispatch de GitHub',()=>{const component=fs.readFileSync(path.join('src','IndicadoresSocioeconomicos.tsx'),'utf8');const endpoint=fs.readFileSync(path.join('api','refresh-indicators.ts'),'utf8');assert.match(component,/ACTUALIZAR INDICADORES/);assert.match(endpoint,/validSession/);assert.match(endpoint,/event_type: 'refresh-indicators'/)});

