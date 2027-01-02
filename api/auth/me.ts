import {json,options,validSession,productionDeployment} from './_lib.ts';
export function OPTIONS(req:Request){return options(req)}
export async function GET(req:Request){return json(req,{authorized:productionDeployment() && await validSession(req)})}
