import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {PGlite} from '@electric-sql/pglite';
import {createApp} from '../server/app.mjs';
import {database,migrate,openPool} from '../server/db.mjs';

test('standalone HTTP application with PostgreSQL',async(t)=>{
  const pg=process.env.TEST_DATABASE_URL?null:new PGlite();
  let queue=Promise.resolve();
  const pool=pg ? {query:(...args)=>queue.then(()=>pg.query(...args)),async connect(){
    const previous=queue;let unlock;queue=new Promise(resolve=>{unlock=resolve});await previous;
    return {query:async(sql,values)=>{const result=values?await pg.query(sql,values):(await pg.exec(sql))[0];return {...result,rowCount:result?.affectedRows||result?.rows?.length||0}},release:unlock};
  }} : openPool(process.env.TEST_DATABASE_URL);
  const db=database(pool);
  await migrate(pool);
  await migrate(pool);
  const origin='http://127.0.0.1';
  const server=createApp(db,{origin,secure:true,staticFiles:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await (pg?pg.close():pool.end());});
  const host=origin+':'+server.address().port;
  async function call(path,method='GET',body,token,extra={}){
    const response=await fetch(host+'/api/'+path,{method,headers:{Origin:origin,'Content-Type':'application/json',...(token?{Cookie:token}:{}),...extra},body:body===undefined?undefined:JSON.stringify(body)});
    return {response,data:await response.json(),status:response.status,cookie:response.headers.get('set-cookie')?.split(';')[0]};
  }
  const login={email:'owner@example.test',password:'correct-looking-test-password'};
  let owner,workspace,task,viewer;
  await t.test('auth rejects cross-origin registration and identity header forgery',async()=>{
    assert.equal((await call('auth/register','POST',{...login,name:'Owner'},undefined,{Origin:'https://elsewhere.test'})).status,403);
    assert.equal((await call('v1/workspaces','GET',undefined,undefined,{'x-authenticated-user-id':'forged'})).status,401);
    assert.equal((await call('v1/health')).status,200);
  });
  await t.test('registration, wrong password, secure cookie, and login rotation',async()=>{
    assert.equal((await call('auth/register','POST',{...login,password:'short',name:'Owner'})).status,400);
    const created=await call('auth/register','POST',{...login,name:'Owner'});
    assert.equal(created.status,201);
    assert.match(created.response.headers.get('set-cookie'),/HttpOnly; SameSite=Lax; Max-Age=604800; Secure/);
    assert.equal((await call('auth/login','POST',{...login,password:'incorrect'})).status,401);
    const result=await call('auth/login','POST',login,created.cookie);
    assert.equal(result.status,200);
    owner=result.cookie;
    assert.notEqual(owner,created.cookie);
    assert.equal((await call('auth/session','GET',undefined,created.cookie)).data.user,null);
    assert.equal((await call('auth/session','GET',undefined,owner)).data.user.name,'Owner');
  });
  await t.test('task changes persist, version conflicts do not create audit events',async()=>{
    const w=await call('v1/workspaces','POST',{name:'Quarterly launch'},owner);
    assert.equal(w.status,201);workspace=w.data.id;const q='?workspace='+workspace;
    assert.equal((await call('v1/tasks'+q,'POST',{title:'x',due_date:'2026-02-30'},owner)).status,400);
    const created=await call('v1/tasks'+q,'POST',{title:'Review launch'},owner);
    assert.equal(created.status,201);task=created.data.id;
    assert.equal((await call('v1/tasks/'+task+q,'PATCH',{title:'Review launch',status:'done'},owner,{'If-Match':'1'})).status,200);
    assert.equal((await call('v1/tasks/'+task+q,'PATCH',{title:'Outdated'},owner,{'If-Match':'1'})).status,409);
    const {data}=await call('v1/state'+q,'GET',undefined,owner);
    assert.equal(data.tasks[0].status,'done');
    assert.equal(data.events.filter(e=>e.message.includes('updated')).length,1);
  });
  await t.test('workspace isolation, one-use invitation, and viewer restrictions',async()=>{
    viewer=(await call('auth/register','POST',{name:'Viewer',email:'viewer@example.test',password:login.password})).cookie;
    const q='?workspace='+workspace;
    assert.equal((await call('v1/state'+q,'GET',undefined,viewer)).status,404);
    const invite=await call('v1/invites'+q,'POST',{role:'viewer'},owner);
    assert.equal(invite.status,201);
    assert.equal((await call('v1/join','POST',{token:invite.data.token},viewer)).status,200);
    assert.equal((await call('v1/join','POST',{token:invite.data.token},viewer)).status,404);
    assert.equal((await call('v1/state'+q,'GET',undefined,viewer)).status,200);
    assert.equal((await call('v1/tasks'+q,'POST',{title:'Denied'},viewer)).status,403);
    assert.equal((await call('v1/monitoring'+q,'GET',undefined,viewer)).status,403);
  });
  await t.test('live events, monitoring and server-side logout',async()=>{
    const q='?workspace='+workspace;
    const response=await fetch(host+'/api/v1/events'+q,{headers:{Cookie:owner}});
    assert.match(response.headers.get('content-type'),/text\/event-stream/);
    const reader=response.body.getReader();
    assert.match(new TextDecoder().decode((await reader.read()).value),/event: update/);
    await reader.cancel();
    assert.ok((await call('v1/monitoring'+q,'GET',undefined,owner)).data.requests>0);
    assert.equal((await call('auth/logout','POST',{},owner)).status,200);
    assert.equal((await call('v1/workspaces','GET',undefined,owner)).status,401);
  });
});
