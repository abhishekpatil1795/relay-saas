import handler from "vinext/server/fetch-handler";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";
import { verifyAccess } from '../lib/access.mjs';

const worker = {
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    const authEnv=env as Cloudflare.Env & {AUTH_MODE?:string;ACCESS_ISSUER?:string;ACCESS_AUDIENCE?:string};
    if(authEnv.AUTH_MODE==='cloudflare-access'){
      try{
        const identity=await verifyAccess(request.headers.get('Cf-Access-Jwt-Assertion'),authEnv.ACCESS_ISSUER,authEnv.ACCESS_AUDIENCE);
        const url=new URL(request.url);
        if(url.pathname==='/signout-with-chatgpt')return Response.redirect(url.origin+'/cdn-cgi/access/logout');
        if(url.pathname==='/signin-with-chatgpt')return Response.redirect(url.origin+'/');
        const headers=new Headers(request.headers);
        for(const key of [...headers.keys()])if(key.startsWith('oai-authenticated-'))headers.delete(key);
        headers.set('oai-authenticated-user-id',identity.id);headers.set('oai-authenticated-user-email',identity.email);
        request=new Request(request,{headers});
      }catch{return Response.json({error:'Valid Cloudflare Access identity required'},{status:401})}
    }
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    const response=await runWithConnectorBinding(binding, () => handler.fetch(request, env, ctx));
    const secure=new Response(response.body,response);
    secure.headers.set('X-Content-Type-Options','nosniff');
    secure.headers.set('Referrer-Policy','strict-origin-when-cross-origin');
    secure.headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=()');
    return secure;
  },
};

export default worker;
