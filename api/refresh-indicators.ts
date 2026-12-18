import {validSession} from './auth/_lib.ts';
import type { VercelRequest, VercelResponse } from '@vercel/node';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', 'https://jalfpozuelo-alt.github.io');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Refresh-Key');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });
  const session=await validSession(req as any);
  const expected = process.env.INDICATORS_REFRESH_PASSWORD || process.env.REFRESH_PASSWORD || process.env.ADMIN_PASSWORD;
  if (!session && (!expected || req.headers['x-refresh-key'] !== expected)) return res.status(401).json({ error: 'No autorizado' });
  const token = process.env.PRIVATE_DATA_TOKEN;
  if (!token) return res.status(503).json({ error: 'Falta configurar el token de actualización' });
  const response = await fetch('https://api.github.com/repos/jalfpozuelo-alt/mi-actualidad/actions/workflows/indicators.yml/dispatches', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref: 'codex/employment-activity-preview' })
  });
  if (!response.ok) return res.status(502).json({ error: 'GitHub rechazó el lanzamiento', githubStatus: response.status });
  return res.status(202).json({ started: true });
}
