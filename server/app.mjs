import express from 'express';
import helmet from 'helmet';
import path from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {authRoutes,getIdentity} from './auth.mjs';
import {handleApi} from './api.mjs';

export function createApp(db,{origin,secure=origin.startsWith('https:'),trustProxy=false,staticFiles=true}){
  const app=express();
  app.disable('x-powered-by');
  if(trustProxy)app.set('trust proxy',1);
  app.use(helmet({strictTransportSecurity:secure?undefined:false,contentSecurityPolicy:{directives:{'upgrade-insecure-requests':secure?[]:null,'style-src':["'self'","'unsafe-inline'"]}}}));
  app.use('/api',(req,res,next)=>{res.set('Cache-Control','no-store');next()});
  function sameOrigin(req,res,next){
    if(req.get('Origin')!==origin)return res.status(403).json({error:'Same-origin request required'});
    if(!req.is('application/json'))return res.status(415).json({error:'Use application/json'});
    next();
  }
  authRoutes(app,db,{secure,sameOrigin,jsonParser:express.json({limit:'16kb'})});
  app.use('/api/v1',async(req,res)=>{
    const abort=new AbortController();
    res.on('close',()=>abort.abort());
    const target=new URL(req.originalUrl,origin);
    const options={method:req.method,headers:req.headers,signal:abort.signal};
    if(!['GET','HEAD'].includes(req.method)){options.body=Readable.toWeb(req);options.duplex='half';}
    const identity=target.pathname==='/api/v1/health'?null:await getIdentity(db,req);
    const upstream=await handleApi(new Request(target,options),db,identity);
    res.status(upstream.status);
    for(const [key,value] of upstream.headers)res.set(key,value);
    if(upstream.headers.get('content-type')?.startsWith('text/event-stream'))res.flushHeaders();
    if(!upstream.body)return res.end();
    try{await pipeline(Readable.fromWeb(upstream.body),res)}catch(error){if(!abort.signal.aborted)throw error;}
  });
  app.use('/api',(req,res)=>res.status(404).json({error:'Endpoint not found'}));
  if(staticFiles){
    const dist=path.resolve('dist');
    app.use('/assets',express.static(path.join(dist,'assets'),{immutable:true,maxAge:'1y'}));
    app.use(express.static(dist,{index:false}));
    app.get(['/', '/docs'],(req,res)=>res.set('Cache-Control','no-cache').sendFile(path.join(dist,'index.html')));
  }
  app.use((error,req,res,next)=>{
    if(res.headersSent)return next(error);
    const status=error.type==='entity.too.large'?413:error.type==='entity.parse.failed'?400:500;
    if(status===500)console.error(JSON.stringify({event:'server_request_error',code:error.code??'UNKNOWN'}));
    res.status(status).json({error:status===413?'Request body exceeds 16 KB':status===400?'Invalid JSON':'Unexpected server error'});
  });
  return app;
}
