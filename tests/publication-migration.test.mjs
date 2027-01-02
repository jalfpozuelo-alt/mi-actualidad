import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { productionOrigin } from '../src/publication.ts';
import { productionDeployment } from '../api/auth/_lib.ts';
import { POST as refreshNews } from '../api/refresh.ts';
import { POST as refreshGovernments } from '../api/refresh-governments.ts';
import { POST as updateMeasure } from '../api/admin-measure.ts';
import { POST as askOpenAI } from '../api/ask-openai.ts';
import refreshIndicators from '../api/refresh-indicators.ts';
import { GET as ownerSession } from '../api/auth/me.ts';
import { GET as login } from '../api/auth/google.ts';

test('la URL oficial es única; un preview no muestra administración', () => {
  assert.equal(productionOrigin('https://mi-actualidad.vercel.app'), true);
  assert.equal(productionOrigin('https://mi-actualidad-preview.vercel.app'), false);
  assert.equal(productionOrigin('https://jalfpozuelo-alt.github.io'), false);
});
test('la vista previa no despacha workflows, no escribe datos ni consume OpenAI', async () => {
  const previous = process.env.VERCEL_ENV, previousFetch = globalThis.fetch;
  try {
    process.env.VERCEL_ENV = 'preview';
    globalThis.fetch = () => { throw new Error('No se permiten llamadas externas en esta prueba'); };
    assert.equal(productionDeployment(), false);
    for (const handler of [refreshNews, refreshGovernments, updateMeasure, askOpenAI]) {
      const response = await handler(new Request('https://preview.example/api', { method:'POST' }));
      assert.equal(response.status, 403);
    }
    let status;
    await refreshIndicators({method:'POST',headers:{}},{setHeader(){},status(s){status=s;return this;},json(){return this;}});
    assert.equal(status,403);
    assert.deepEqual(await (await ownerSession(new Request('https://preview.example/api/auth/me'))).json(),{authorized:false});
    assert.equal((await login()).status,403);
    process.env.VERCEL_ENV = 'production';
    assert.equal(productionDeployment(), true);
  } finally {
    if (previous === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = previous;
    globalThis.fetch = previousFetch;
  }
});
test('los recolectores conservan los commits de datos sin una segunda publicación', () => {
  for(const name of ['generate','governments','indicators-manual','indicators-daily','socioeconomic-history']) {
    const workflow = fs.readFileSync(`.github/workflows/${name}.yml`,'utf8');
    assert.match(workflow,/git push/);
    assert.doesNotMatch(workflow,/gh workflow run deploy\.yml/);
  }
  const legacy=fs.readFileSync('.github/workflows/deploy.yml','utf8');
  assert.match(legacy,/workflow_dispatch:/);
  assert.doesNotMatch(legacy,/\n\s*push:/);
  assert.match(legacy,/github\.ref == 'refs\/heads\/main'/);
  assert.doesNotMatch(legacy,/npm run build/);
});
test('redirección histórica conserva rutas, parámetros y pestaña sin cambiar de dominio de destino', () => {
  const html = fs.readFileSync('scripts/pages-redirect.html','utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  for(const [pathname,expected] of [['/mi-actualidad/','/'],['/mi-actualidad/data/ipc.json','/data/ipc.json'],['/mi-actualidad//evil.example','//evil.example']]) {
    let actual; vm.runInNewContext(script,{URL,location:{pathname,search:'?x=1',hash:'#ipc',replace(url){actual=new URL(url)}}});
    assert.equal(actual.origin,'https://mi-actualidad.vercel.app');
    assert.equal(actual.pathname,expected); assert.equal(actual.search,'?x=1'); assert.equal(actual.hash,'#ipc');
  }
});
