import {json,options,validSession} from './_lib.ts';
export function OPTIONS(req:Request){return options(req)}
export async function GET(req:Request){return json(req,{authorized:await validSession(req)})}
