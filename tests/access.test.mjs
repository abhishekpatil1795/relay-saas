import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyAccess } from '../lib/access.mjs';
const encode=data=>Buffer.from(typeof data==='string'?data:JSON.stringify(data)).toString('base64url');
test('standalone identity validates signature, issuer, audience and expiration',async()=>{
  const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
  const jwk=await crypto.subtle.exportKey('jwk',pair.publicKey);jwk.kid='test';
  const issuer='https://relay-test.cloudflareaccess.com',audience='relay-audience';
  const claims={iss:issuer,aud:[audience],sub:'stable-user',email:'user@example.test',exp:Math.floor(Date.now()/1000)+300};
  const sign=async payload=>{const data=encode({alg:'RS256',kid:'test'})+'.'+encode(payload);const sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',pair.privateKey,new TextEncoder().encode(data));return data+'.'+Buffer.from(sig).toString('base64url')};
  const keys=async()=>Response.json({keys:[jwk]});
  assert.deepEqual(await verifyAccess(await sign(claims),issuer,audience,keys),{id:'stable-user',email:'user@example.test'});
  await assert.rejects(verifyAccess(await sign({...claims,exp:1}),issuer,audience,keys));
  await assert.rejects(verifyAccess(await sign({...claims,aud:['wrong']}),issuer,audience,keys));
  await assert.rejects(verifyAccess(await sign({...claims,iss:'https://other.cloudflareaccess.com'}),issuer,audience,keys));
  const valid=await sign(claims),parts=valid.split('.');parts[1]=encode({...claims,email:'attacker@example.test'});await assert.rejects(verifyAccess(parts.join('.'),issuer,audience,keys));
  await assert.rejects(verifyAccess(null,issuer,audience,keys));
  await assert.rejects(verifyAccess(valid,'https://untrusted.example',audience,keys));
});
