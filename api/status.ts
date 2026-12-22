const ALLOWED_ORIGINS = ["https://jalfpozuelo-alt.github.io","https://mi-actualidad.vercel.app"];
const REPO = "jalfpozuelo-alt/mi-actualidad";
const headers=(req)=>{const origin=req.headers.get("origin")||"";return {"Access-Control-Allow-Credentials":"true","Access-Control-Allow-Origin":ALLOWED_ORIGINS.includes(origin)?origin:ALLOWED_ORIGINS[0],"Access-Control-Allow-Headers":"content-type,x-refresh-password","Access-Control-Allow-Methods":"GET,POST,OPTIONS","Vary":"Origin"}};
const json=(req,body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json",...headers(req)}});
export function OPTIONS(req){return new Response(null,{headers:headers(req)})}
export async function GET(req){
 const after=new URL(req.url).searchParams.get('after');
 const kind=new URL(req.url).searchParams.get('kind');
 if(kind==='deployment'){
  const sha=new URL(req.url).searchParams.get('sha')||'';
  const token=process.env.VERCEL_TOKEN, projectId=process.env.VERCEL_PROJECT_ID;
  if(!token||!projectId)return json(req,{ok:false,stage:'unavailable',label:'No se puede consultar el despliegue de Vercel'},503);
  const response=await fetch(\`https://api.vercel.com/v6/deployments?projectId=\${encodeURIComponent(projectId)}&target=production&limit=20\`,{headers:{Authorization:\`Bearer \${token}\`}});
  if(!response.ok)return json(req,{ok:false,stage:'error',label:'No se pudo consultar Vercel'},502);
  const body=await response.json(); const deployment=(body.deployments||[]).find((item:any)=>item.meta?.githubCommitSha===sha||item.gitSource?.sha===sha); const state=deployment?.readyState||deployment?.state;
  if(!deployment)return json(req,{ok:true,stage:'waiting',label:'Esperando publicación en Vercel'});
  return json(req,{ok:state==='READY',stage:state==='READY'?'ready':state==='ERROR'||state==='CANCELED'?'error':'building',label:state==='READY'?'Vercel ha publicado la nueva versión':state==='ERROR'||state==='CANCELED'?'Vercel no pudo publicar la nueva versión':'Esperando publicación en Vercel'});
 }
 const workflow=kind==='indicators'?'indicators-manual.yml':'generate.yml';
 const r=await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${workflow}/runs?per_page=20`,{headers:{"Accept":"application/vnd.github+json","Authorization":`Bearer ${process.env.GITHUB_TOKEN}`,"X-GitHub-Api-Version":"2022-11-28"}});
 if(!r.ok)return json(req,{ok:false,stage:"error"},502);
 const d=await r.json();
 const run=(d.workflow_runs||[]).find(candidate=>!after||new Date(candidate.created_at).getTime()>=new Date(after).getTime()-5_000);
 if(!run)return json(req,{ok:true,stage:"queued",progress:10,label:"Esperando a que GitHub inicie la actualización"});
 const failed=run.status==="completed"&&run.conclusion!=="success";
 let generatedSha=run.status==="completed"&&run.conclusion==="success"?null:run.head_sha;
 if(generatedSha===null){
  const commitsResponse=await fetch(\`https://api.github.com/repos/\${REPO}/commits?per_page=20&since=\${encodeURIComponent(run.created_at)}\`,{headers:{"Accept":"application/vnd.github+json","Authorization":\`Bearer \${process.env.GITHUB_TOKEN}\`,"X-GitHub-Api-Version":"2022-11-28"}});
  if(commitsResponse.ok){const commits=await commitsResponse.json();const generated=commits.find((c:any)=>String(c.commit?.message||"").startsWith("data: refresh socioeconomic indicators"));generatedSha=generated?.sha||null;}
 }
 const stages=kind==='indicators'?{queued:["Actualización de indicadores en cola",10],in_progress:["Actualizando indicadores socioeconómicos",55],completed:["Indicadores actualizados",100]}:{queued:["En cola",10],in_progress:["Recopilando y traduciendo titulares",45],completed:["Publicación terminada",100]};
 const [label,progress]=stages[run.status]||["Comprobando estado",15];
 return json(req,{ok:!failed,stage:failed?"error":run.status,conclusion:run.conclusion,label:failed?"La actualización terminó con error":label,progress:failed?0:progress,updatedAt:run.updated_at,createdAt:run.created_at,headSha:generatedSha});
}
