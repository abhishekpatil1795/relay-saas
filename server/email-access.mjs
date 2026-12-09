import { createHash,randomBytes } from 'node:crypto';
import { z } from 'zod';
import nodemailer from 'nodemailer';

const digest=value=>createHash('sha256').update(value).digest('hex');
const query=(db,sql,...values)=>db.prepare(sql).bind(...values);
const emailSchema=z.string().trim().toLowerCase().email().max(254);
const requestSchema=z.object({email:emailSchema}).strict();
const confirmSchema=z.object({token:z.string().regex(/^[a-f0-9]{64}$/),password:z.string().min(12).max(128)}).strict();

export function createMailer({smtpUrl,resendKey,from,origin}){
  const message=({email,token})=>({
    from,to:email,subject:'Set or reset your Relay password',
    text:'Open this one-use link within 30 minutes to confirm your address and set a password. If you did not request it, ignore this email.\n\n'+origin+'/#access='+token
  });
  if(resendKey){
    if(!from||smtpUrl)throw new Error('Set MAIL_FROM and configure only one mail transport');
    return async payload=>{
      const response=await fetch('https://api.resend.com/emails',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+resendKey},
        body:JSON.stringify(message(payload))
      });
      await response.body?.cancel();
      if(!response.ok)throw new Error('Mail delivery failed');
    };
  }
  if(!smtpUrl&&!from)return null;
  if(!smtpUrl||!from)throw new Error('Set both SMTP_URL and MAIL_FROM');
  const address=new URL(smtpUrl);
  if(!['smtp:','smtps:'].includes(address.protocol))throw new Error('SMTP_URL must use smtp or smtps');
  const secure=address.protocol==='smtps:';
  const transport=nodemailer.createTransport({
    host:address.hostname,port:Number(address.port||(secure?465:587)),secure,requireTLS:!secure,
    auth:{user:decodeURIComponent(address.username),pass:decodeURIComponent(address.password)},
    connectionTimeout:5000,greetingTimeout:5000,socketTimeout:10000
  });
  return payload=>transport.sendMail(message(payload));
}

export function emailAccessRoutes(app,db,{send,sameOrigin,jsonParser,hashPassword,clearSession,checkPassword}){
  app.get('/api/auth/config',(req,res)=>res.json({emailAccess:Boolean(send)}));
  if(!send)return ()=>{};
  function queueLink(user){
    if(!user)return;
    void (async()=>{
      const token=randomBytes(32).toString('hex');
      const hash=digest(token);
      const now=Date.now();
      const reserved=await db.transaction(async tx=>{
        const account=await query(tx,'SELECT id FROM users WHERE id=? FOR UPDATE',user.id).first();
        if(!account)return false;
        const recent=await query(tx,'SELECT token_hash FROM email_access_tokens WHERE user_id=? AND expires_at>? LIMIT 1',user.id,now+29*60000).first();
        if(recent)return false;
        await query(tx,'INSERT INTO email_access_tokens (token_hash,user_id,expires_at) VALUES (?,?,?)',hash,user.id,now+30*60000).run();
        return true;
      });
      if(!reserved)return;
      try{await send({email:user.email,token})}
      catch{
        await query(db,'DELETE FROM email_access_tokens WHERE token_hash=?',hash).run();
        throw new Error('Delivery failed');
      }
    })().catch(()=>console.error(JSON.stringify({event:'access_email_delivery_failed'})));
  }
  app.post('/api/auth/request-access',sameOrigin,jsonParser,async(req,res)=>{
    const parsed=requestSchema.safeParse(req.body);
    if(!parsed.success)return res.status(400).json({error:'Enter a valid email address.'});
    const now=Date.now();
    const key='access:'+digest(req.ip)+':'+Math.floor(now/600000);
    const limit=await query(db,'INSERT INTO rate_limits(key,count,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=rate_limits.count+1 RETURNING count',key,now+1200000).first();
    if(limit.count>12)return res.status(429).json({error:'Try again later.'});
    queueLink(await query(db,'SELECT id,email FROM users WHERE email=?',parsed.data.email).first());
    return res.status(202).json({message:'If the address has an account, a link will arrive shortly.'});
  });
  app.post('/api/auth/confirm-access',sameOrigin,jsonParser,async(req,res)=>{
    const parsed=confirmSchema.safeParse(req.body);
    if(!parsed.success)return res.status(400).json({error:'Use a valid link and a password of at least 12 characters.'});
    const tokenHash=digest(parsed.data.token);
    const candidate=await query(db,'SELECT user_id FROM email_access_tokens WHERE token_hash=? AND expires_at>?',tokenHash,Date.now()).first();
    if(!candidate)return res.status(400).json({error:'This link expired or was already used.'});
    if(!await checkPassword(res,parsed.data.password))return;
    const passwordHash=await hashPassword(parsed.data.password);
    const changed=await db.transaction(async tx=>{
      await query(tx,'SELECT id FROM users WHERE id=? FOR UPDATE',candidate.user_id).first();
      const token=await query(tx,'DELETE FROM email_access_tokens WHERE token_hash=? AND expires_at>? RETURNING user_id',tokenHash,Date.now()).first();
      if(!token)return false;
      await query(tx,'UPDATE users SET password_hash=?,email_verified_at=? WHERE id=?',passwordHash,Date.now(),token.user_id).run();
      for(const table of ['email_access_tokens','sessions','api_tokens'])await query(tx,'DELETE FROM '+table+' WHERE user_id=?',token.user_id).run();
      return true;
    });
    if(!changed)return res.status(400).json({error:'This link expired or was already used.'});
    return clearSession(res).json({ok:true});
  });
  return queueLink;
}
