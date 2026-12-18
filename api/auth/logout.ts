import {options} from './_lib.ts';
export function OPTIONS(req:Request){return options(req)}
export async function POST(req:Request){return new Response(JSON.stringify({ok:true}),{headers:{'content-type':'application/json','Set-Cookie':'mi_admin_session=; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=0',...((await import('./_lib.ts')).cors(req))}})}
