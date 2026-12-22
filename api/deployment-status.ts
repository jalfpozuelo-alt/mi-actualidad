import type { VercelRequest, VercelResponse } from '@vercel/node';
export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', 'https://mi-actualidad.vercel.app');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Método no permitido' });
  const sha = String(req.query.sha || '');
  const after = String(req.query.after || '');
  const token = process.env.VERCEL_TOKEN;
  const projectId = process.env.VERCEL_PROJECT_ID;
  if (!sha || !token || !projectId) return res.status(503).json({ ok: false, stage: 'unavailable', label: 'No se puede consultar el despliegue de Vercel' });
  const response = await fetch(`https://api.vercel.com/v6/deployments?projectId=${encodeURIComponent(projectId)}&target=production&limit=20`, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) return res.status(502).json({ ok: false, stage: 'error', label: 'No se pudo consultar Vercel' });
  const body = await response.json();
  const deployment = (body.deployments || []).find((item: any) => item.meta?.githubCommitSha === sha || item.gitSource?.sha === sha || (after && new Date(item.createdAt || 0).getTime() >= new Date(after).getTime()));
  if (!deployment) return res.status(200).json({ ok: true, stage: 'waiting', label: 'Esperando publicación en Vercel', sha });
  const state = deployment.readyState || deployment.state;
  return res.status(200).json({ ok: state === 'READY', stage: state === 'READY' ? 'ready' : state === 'ERROR' || state === 'CANCELED' ? 'error' : 'building', label: state === 'READY' ? 'Vercel ha publicado la nueva versión' : state === 'ERROR' || state === 'CANCELED' ? 'Vercel no pudo publicar la nueva versión' : 'Esperando publicación en Vercel', sha, deploymentId: deployment.uid });
}
