import {productionDeployment} from "./auth/_lib.ts";
const ALLOWED=['https://jalfpozuelo-alt.github.io','https://mi-actualidad.vercel.app'];
const cors=(req:Request)=>{const origin=req.headers.get('origin')||'';const allowed=ALLOWED.includes(origin)||origin.startsWith('https://jalfpozuelo-alt.github.io');return {'Access-Control-Allow-Origin':allowed?origin:ALLOWED[0],'Access-Control-Allow-Headers':'content-type,x-admin-password','Access-Control-Allow-Methods':'POST,OPTIONS','Access-Control-Max-Age':'600','Vary':'Origin'}};
const json=(req:Request,body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json',...cors(req)}});
const auth=async(req:Request)=>{if((await import('./auth/_lib.ts')).validSession(req))return true;return Boolean(process.env.ADMIN_PASSWORD)&&req.headers.get('x-admin-password')===process.env.ADMIN_PASSWORD;};
const cleanAnswer=(value:string)=>value
  .replace(/\[([^\]]+)\]\((?:https?:\/\/|www\.)[^)]+\)/gi,'$1')
  .replace(/https?:\/\/[^\s)\]>]+/gi,'')
  .replace(/\bwww\.[^\s)\]>]+/gi,'')
  .replace(/[ \t]{2,}/g,' ')
  .replace(/\n{3,}/g,'\n\n')
  .trim();
export function OPTIONS(req:Request){return new Response(null,{status:204,headers:cors(req)})}
export async function POST(req:Request){
 if(!productionDeployment())return json(req,{ok:false,message:"Vista previa de solo lectura"},403);
  if(!(await auth(req))) return json(req,{ok:false,message:'No autorizado'},401);
  if(!process.env.OPENAI_API_KEY) return json(req,{ok:false,message:'OPENAI_API_KEY no está configurada'},503);
  try{
    const body=await req.json();
    const text=String(body.text||'').trim().slice(0,8000);
    const title=String(body.title||'').trim().slice(0,300);
    if(!text) return json(req,{ok:false,message:'Medida vacía'},400);
    const prompt=`Verifica de forma breve esta medida del programa electoral del futuro Gobierno del Partido Popular y responde en español. El objeto de seguimiento es exclusivamente ese Gobierno y sus actuaciones desde su toma de posesión; no atribuyas al Gobierno del PP decisiones tomadas por el Gobierno de Pedro Sánchez ni por gobiernos anteriores. Puedes mencionar actuaciones anteriores solo como contexto y dejando claro que no cuentan como cumplimiento del PP. Si el Gobierno del PP todavía no ha tomado posesión, responde “todavía no evaluable” y no lo sustituyas por el estado de la medida bajo otro Gobierno. Usa únicamente fuentes oficiales cuando sea posible. Indica: estado respecto al Gobierno del PP (todavía no evaluable, pendiente, en curso o cumplida), evidencias oficiales fechadas y el organismo que las publica. No inventes datos.

${title}
${text}`;
    const response=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{'content-type':'application/json','authorization':`Bearer ${process.env.OPENAI_API_KEY}`},body:JSON.stringify({model:process.env.OPENAI_MODEL||'gpt-4o-mini',input:prompt,tools:[{type:'web_search',search_context_size:'low',filters:{allowed_domains:['boe.es','lamoncloa.gob.es','inclusion.gob.es','transportes.gob.es','mivau.gob.es','hacienda.gob.es','ine.es','congreso.es','senado.es','administracion.gob.es','europa.eu']}}],max_tool_calls:4,max_output_tokens:1800,reasoning:{effort:'low'}})});
    const payload=await response.json().catch(()=>({}));
    if(!response.ok){
      const status=response.status;
      const code=String(payload?.error?.code||'');
      const kind=status===401?'clave no válida o revocada':status===403?'permiso insuficiente para ese proyecto o modelo':status===429?'cuota, saldo o límite temporal agotado':(code==='model_not_found'?'modelo no disponible':'respuesta no aceptada por OpenAI');
      console.error('OpenAI request rejected',{status,code});
      return json(req,{ok:false,message:`OpenAI rechazó la consulta: ${kind}`},502);
    }
    const rawAnswer=typeof payload.output_text==='string'&&payload.output_text.trim()?payload.output_text.trim():(Array.isArray(payload.output)?payload.output.filter((item:any)=>item?.type==='message').flatMap((item:any)=>Array.isArray(item.content)?item.content:[]).filter((part:any)=>part?.type==='output_text'&&typeof part.text==='string').map((part:any)=>part.text).join(' ').trim():'') || 'Sin respuesta';
    const answer=cleanAnswer(rawAnswer);
    return json(req,{ok:true,answer,usage:payload.usage||null});
  }catch(error){
    console.error('OpenAI handler error',error instanceof Error?error.name:'unknown');
    return json(req,{ok:false,message:'Error interno al consultar OpenAI'},500);
  }
}
