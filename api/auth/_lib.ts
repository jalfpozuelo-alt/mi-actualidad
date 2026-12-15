const PUBLIC_ORIGINS=['https://jalfpozuelo-alt.github.io','https://mi-actualidad.vercel.app'];
export const APP_URL=process.env.PUBLIC_APP_URL||'https://jalfpozuelo-alt.github.io/mi-actualidad/';
export const CALLBACK_URL='https://mi-actualidad.vercel.app/api/auth/callback/google';
export function cors(req:Request){const origin=req.headers.get('origin')||'';const allowed=PUBLIC_ORIGINS.includes(origin)||origin.startsWith('https://jalfpozuelo-alt.github.io');return {'Access-Control-Allow-Origin':allowed?origin:PUBLIC_ORIGINS[0],'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Vary':'Origin'};}
export function cookie(req:Request,name:string){const raw=req.headers.get('cookie')||'';return raw.split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1)||'';}
function b64(data:string){return btoa(data).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');}
function unb64(data:string){return atob(data.replace(/-/g,'+').replace(/_/g,'/'));}
async function key(){return crypto.subtle.importKey('raw',new TextEncoder().encode(process.env.AUTH_SESSION_SECRET||''),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);}
export async function signSession(email:string){const payload=b64(JSON.stringify({email,exp:Date.now()+1000*60*60*24*30}));const sig=b64(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC',await key(),new TextEncoder().encode(payload)))));return payload+'.'+sig;}
export async function validSession(req:Request){const token=cookie(req,'mi_admin_session');if(!token||!process.env.AUTH_SESSION_SECRET)return false;const [payload,sig]=token.split('.');if(!payload||!sig)return false;const ok=await crypto.subtle.verify('HMAC',await key(),Uint8Array.from(atob(sig.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)),new TextEncoder().encode(payload));if(!ok)return false;try{const x=JSON.parse(unb64(payload));return x.email===process.env.ADMIN_EMAIL&&x.exp>Date.now()}catch{return false}}
export function json(req:Request,body:unknown,status=200){return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json',...cors(req)}})}
export function options(req:Request){return new Response(null,{status:204,headers:cors(req)})}
