// Optional standalone Cloudflare deployment. Sites uses its own trusted authentication boundary.
const decode=value=>Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
export async function verifyAccess(token,issuer,audience,fetcher=fetch){
  if(!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer)||!audience)throw new Error('Invalid Access configuration');
  const parts=token?.split('.');if(parts?.length!==3)throw new Error('Missing Access assertion');
  const header=JSON.parse(new TextDecoder().decode(decode(parts[0]))),payload=JSON.parse(new TextDecoder().decode(decode(parts[1])));
  if(header.alg!=='RS256'||!header.kid)throw new Error('Invalid signing algorithm');
  const now=Math.floor(Date.now()/1000);
  if(payload.iss!==issuer||!Array.isArray(payload.aud)||!payload.aud.includes(audience)||typeof payload.exp!=='number'||payload.exp<=now||(payload.nbf&&payload.nbf>now+30)||typeof payload.sub!=='string'||typeof payload.email!=='string')throw new Error('Invalid identity claims');
  const response=await fetcher(issuer+'/cdn-cgi/access/certs',{cf:{cacheTtl:300,cacheEverything:true}});if(!response.ok)throw new Error('Identity keys unavailable');
  const keys=await response.json(),jwk=keys.keys?.find(k=>k.kid===header.kid&&k.kty==='RSA');if(!jwk)throw new Error('Signing key unavailable');
  const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  const valid=await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode(parts[2]),new TextEncoder().encode(parts[0]+'.'+parts[1]));
  if(!valid)throw new Error('Invalid signature');return {id:payload.sub,email:payload.email};
}
