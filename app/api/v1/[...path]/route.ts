import { env } from 'cloudflare:workers';
import { getChatGPTUser } from '../../../chatgpt-auth';
import { handleApi } from '../../../../lib/api.mjs';
export const dynamic = 'force-dynamic';
async function route(request:Request){
  if(!env.DB)return Response.json({error:'Database unavailable'},{status:503});
  const u=await getChatGPTUser();
  return handleApi(request,env.DB,u?{id:u.userId,name:u.displayName,email:u.email}:null);
}
export {route as GET,route as POST,route as PATCH,route as DELETE};
