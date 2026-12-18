import type { VercelRequest, VercelResponse } from '@vercel/node';
export default async function handler(req:VercelRequest,res:VercelResponse){
  if(req.method!=='GET')return res.status(405).json({error:'Método no permitido'});
  const token=process.env.PRIVATE_DATA_TOKEN;if(!token)return res.status(503).json({error:'Falta configurar el token'});
  const after=String(req.query.after||'');
  const r=await fetch('https://api.github.com/repos/jalfpozuelo-alt/mi-actualidad/actions/runs?event=repository_dispatch&per_page=10',{headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}});
  if(!r.ok)return res.status(502).json({error:'No se pudo consultar GitHub'});
  const x=await r.json();const run=(x.workflow_runs||[]).find((v:any)=>!after||new Date(v.created_at).getTime()>=Date.parse(after));
  if(!run)return res.status(200).json({stage:'waiting',label:'Esperando a GitHub…',progress:5,ok:true});
  const labels=['Actualizando datos de empleo…','Actualizando datos del paro registrado…','Actualizando PIB y actividad económica…','Actualizando IPC…','Validando indicadores…'];
  if(run.status!=='completed')return res.status(200).json({stage:'running',label:labels[Math.min(Math.floor((Date.now()-Date.parse(run.created_at))/120000),labels.length-1)],progress:35,ok:true});
  if(run.conclusion!=='success')return res.status(200).json({stage:'error',label:'La actualización de indicadores ha fallado en GitHub.',progress:100,ok:false});
  return res.status(200).json({stage:'completed',label:'Actualización terminada. Recarga para ver los datos.',progress:100,ok:true});
}
