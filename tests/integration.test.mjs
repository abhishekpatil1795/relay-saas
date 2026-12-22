import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {openLocalDatabase} from '../server/local-db.mjs';
import {createApp} from '../server/app.mjs';
import {database,migrate,openPool} from '../server/db.mjs';

test('standalone HTTP application with PostgreSQL',async(t)=>{
  const pool=process.env.TEST_DATABASE_URL?openPool(process.env.TEST_DATABASE_URL):openLocalDatabase();
  const db=database(pool);
  await migrate(pool);
  await migrate(pool);
  const origin='http://127.0.0.1';
  const server=createApp(db,{origin,secure:true,staticFiles:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await pool.end();});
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
    const created=await call('v1/tasks'+q,'POST',{title:'Review launch',description:'Preserve the release context',priority:'high',due_date:'2027-01-03'},owner);
    assert.equal(created.status,201);task=created.data.id;
    assert.equal((await call('v1/tasks/'+task+q,'PATCH',{title:'Review launch',status:'done'},owner,{'If-Match':'1'})).status,200);
    assert.equal((await call('v1/tasks/'+task+q,'PATCH',{title:'Outdated'},owner,{'If-Match':'1'})).status,409);
    const {data}=await call('v1/state'+q,'GET',undefined,owner);
    assert.equal(data.tasks[0].status,'done');
    assert.equal(data.tasks[0].description,'Preserve the release context');
    assert.equal(data.tasks[0].priority,'high');
    assert.equal(data.tasks[0].due_date,'2027-01-03');
    assert.equal(data.events.filter(e=>e.message.includes('updated')).length,1);
  });
  await t.test('workspace isolation, one-use invitation, and viewer restrictions',async()=>{
    viewer=(await call('auth/register','POST',{name:'Viewer',email:'viewer@example.test',password:login.password})).cookie;
    const q='?workspace='+workspace;
    assert.equal((await call('v1/state'+q,'GET',undefined,viewer)).status,404);
    const invite=await call('v1/invites'+q,'POST',{role:'viewer',email:'viewer@example.test'},owner);
    assert.equal(invite.status,201);
    assert.match(invite.data.link,/#invite=/);
    assert.equal((await call('v1/join','POST',{token:invite.data.token},owner)).status,404);
    assert.equal((await call('v1/join','POST',{token:invite.data.token},viewer)).status,200);
    assert.equal((await call('v1/join','POST',{token:invite.data.token},viewer)).status,404);
    assert.equal((await call('v1/state'+q,'GET',undefined,viewer)).status,200);
    assert.ok((await call('v1/state'+q,'GET',undefined,viewer)).data.members.every(member=>!('email' in member)));
    assert.equal((await call('v1/tasks'+q,'POST',{title:'Denied'},viewer)).status,403);
    assert.equal((await call('v1/monitoring'+q,'GET',undefined,viewer)).status,403);
  });
  await t.test('handoff checkpoints are personal and viewers can acknowledge a brief',async()=>{
    const q='?workspace='+workspace;
    const brief=(await call('v1/handoff'+q,'GET',undefined,viewer)).data;
    assert.ok(brief.events.length>0);
    assert.equal((await call('v1/handoff'+q,'POST',{through:brief.through+9999},viewer)).status,400);
    assert.equal((await call('v1/handoff'+q,'POST',{through:brief.through},viewer)).status,200);
    assert.deepEqual((await call('v1/handoff'+q,'GET',undefined,viewer)).data.events,[]);
    assert.ok((await call('v1/handoff'+q,'GET',undefined,owner)).data.events.length>0);
  });
  await t.test('rejects oversized bodies and revokes member access',async()=>{
    const q='?workspace='+workspace;
    assert.equal((await call('v1/tasks'+q,'POST',{title:'Large',description:'x'.repeat(17000)},owner)).status,413);
    const member=(await call('v1/state'+q,'GET',undefined,owner)).data.members.find(m=>m.role==='viewer');
    assert.equal((await call('v1/members/'+member.id+q,'DELETE',undefined,owner)).status,200);
    assert.equal((await call('v1/handoff'+q,'GET',undefined,viewer)).status,404);
  });
  await t.test('the task cap permits only one concurrent insert at the boundary',async()=>{
    const q='?workspace='+workspace;
    await pool.query("INSERT INTO tasks (id,workspace_id,title,description,status,priority,label,version,created_at,updated_at) SELECT 'cap-'||i,$1,'Cap fixture','','backlog','low','General',1,0,0 FROM generate_series(1,998) i",[workspace]);
    try{
      const results=await Promise.all(['Final slot A','Final slot B'].map(title=>call('v1/tasks'+q,'POST',{title},owner)));
      assert.deepEqual(results.map(result=>result.status).sort(),[201,409]);
    }finally{
      await pool.query("DELETE FROM tasks WHERE workspace_id=$1 AND id LIKE 'cap-%'",[workspace]);
    }
  });
  await t.test('comments and exports are workspace-scoped',async()=>{
    const q='?workspace='+workspace;
    assert.equal((await call('v1/tasks/'+task+'/comments'+q,'POST',{text:'Ready for the next shift.'},owner)).status,201);
    assert.equal((await call('v1/tasks/'+task+'/comments'+q,'GET',undefined,owner)).data.comments[0].body,'Ready for the next shift.');
    assert.equal((await call('v1/export'+q,'GET',undefined,viewer)).status,404);
    const csv=await fetch(host+'/api/v1/export'+q+'&format=csv',{headers:{Cookie:owner}});
    assert.match(csv.headers.get('content-type'),/text\/csv/);
    assert.match(await csv.text(),/Review launch/);
  });
  await t.test('workspace tokens work without an Origin and can be revoked',async()=>{
    const q='?workspace='+workspace;
    const created=await call('v1/tokens'+q,'POST',{label:'Release script'},owner);
    assert.equal(created.status,201);
    const headers={Authorization:'Bearer '+created.data.token,'Content-Type':'application/json'};
    assert.equal((await fetch(host+'/api/v1/tasks'+q,{headers})).status,200);
    assert.equal((await fetch(host+'/api/v1/workspaces',{headers})).status,403);
    assert.equal((await fetch(host+'/api/v1/tasks'+q,{method:'POST',headers,body:JSON.stringify({title:'Created by script'})})).status,201);
    assert.equal((await call('v1/tokens/'+created.data.id+q,'DELETE',undefined,owner)).status,200);
    assert.equal((await fetch(host+'/api/v1/tasks'+q,{headers})).status,401);
  });
  await t.test('checklists and within-column ordering are persisted',async()=>{
    const q='?workspace='+workspace;
    const a=await call('v1/tasks'+q,'POST',{title:'Ordering first',label:'Handoff',checklist:[{text:'Collect notes',done:false}]},owner);
    const b=await call('v1/tasks'+q,'POST',{title:'Ordering second'},owner);
    assert.equal(a.status,201);
    assert.equal(b.status,201);
    assert.equal((await call('v1/tasks/'+b.data.id+'/position'+q,'PATCH',{status:'backlog',before:a.data.id},owner,{'If-Match':'1'})).status,200);
    const tasks=(await call('v1/state'+q,'GET',undefined,owner)).data.tasks;
    assert.ok(tasks.findIndex(t=>t.id===b.data.id)<tasks.findIndex(t=>t.id===a.data.id));
    assert.deepEqual(tasks.find(t=>t.id===a.data.id).checklist,[{text:'Collect notes',done:false}]);
    assert.ok((await call('v1/labels'+q,'GET',undefined,owner)).data.labels.includes('Handoff'));
  });
  await t.test('ownership transfer keeps one owner and allows the former owner to leave',async()=>{
    const other=(await call('v1/workspaces','POST',{name:'Transfer test',starter:true},owner)).data.id;
    const q='?workspace='+other;
    const invite=await call('v1/invites'+q,'POST',{role:'viewer',email:'viewer@example.test'},owner);
    assert.equal((await call('v1/join','POST',{token:invite.data.token},viewer)).status,200);
    const recipient=(await call('v1/state'+q,'GET',undefined,owner)).data.members.find(m=>m.role==='viewer');
    assert.equal((await call('v1/leave'+q,'POST',undefined,owner)).status,409);
    assert.equal((await call('v1/ownership'+q,'POST',{user_id:recipient.id},owner)).status,200);
    assert.equal((await call('v1/state'+q,'GET',undefined,viewer)).data.role,'owner');
    assert.equal((await call('v1/leave'+q,'POST',undefined,owner)).status,200);
    assert.equal((await call('v1/workspaces/'+other+q,'DELETE',undefined,viewer)).status,200);
  });
  await t.test('live events, monitoring and server-side logout',async()=>{
    const q='?workspace='+workspace;
    const response=await fetch(host+'/api/v1/events'+q,{headers:{Cookie:owner}});
    assert.match(response.headers.get('content-type'),/text\/event-stream/);
    const reader=response.body.getReader();
    assert.match(new TextDecoder().decode((await reader.read()).value),/event: update/);
    await reader.cancel();
    const firstEvent=(await call('v1/state'+q,'GET',undefined,owner)).data.events.at(-1).id;
    const resumed=await fetch(host+'/api/v1/events'+q,{headers:{Cookie:owner,'Last-Event-ID':String(firstEvent)},signal:AbortSignal.timeout(8000)});
    const resumeReader=resumed.body.getReader();
    const replay=new TextDecoder().decode((await resumeReader.read()).value);
    assert.ok(Number(replay.match(/id: (\d+)/)?.[1])>firstEvent);
    assert.ok((await call('v1/monitoring'+q,'GET',undefined,owner)).data.requests>0);
    assert.equal((await call('auth/logout','POST',{},owner)).status,200);
    assert.equal((await call('v1/workspaces','GET',undefined,owner)).status,401);
    while (!(await resumeReader.read()).done) {
      // Drain bytes already queued before logout and wait for the server to close.
    }
  });
  await t.test('sign-in attempts have a scoped limit and responses carry request IDs',async()=>{
    const credentials={email:'rate-limit@example.test',password:'invalid-password'};
    let response;
    for(let attempt=0;attempt<13;attempt++)response=await call('auth/login','POST',credentials);
    assert.equal(response.status,429);
    assert.match(response.response.headers.get('x-request-id'),/^[a-f0-9-]{36}$/);
    assert.equal((await call('auth/login','POST',login)).status,200);
  });
});

test('email links are single-use and a reset revokes existing sessions',async(t)=>{
  const pool=openLocalDatabase();
  await migrate(pool);
  const outbox=[];
  const origin='http://127.0.0.1';
  const server=createApp(database(pool),{origin,staticFiles:false,sendAccessLink:async mail=>{outbox.push(mail)}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await pool.end()});
  const url=origin+':'+server.address().port+'/api/auth/';
  const post=(path,payload,cookie)=>fetch(url+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(payload)});
  async function readMail(){
    for(let i=0;i<100;i++){
      if(outbox.length)return outbox.shift();
      await new Promise(resolve=>setTimeout(resolve,10));
    }
    assert.fail('Expected access email');
  }
  const email='mail-flow@example.test';
  const original='initial-email-flow-password';
  const updated='newly-chosen-email-flow-password';
  assert.equal((await post('register',{email,name:'Mail Flow',password:original})).status,202);
  assert.equal((await post('register',{email,name:'Duplicate',password:original})).status,202);
  assert.equal((await post('login',{email,password:original})).status,403);
  const {token}=await readMail();
  assert.equal((await post('confirm-access',{token,password:updated})).status,200);
  assert.equal((await post('confirm-access',{token,password:updated})).status,400);
  const signedIn=await post('login',{email,password:updated});
  assert.equal(signedIn.status,200);
  const cookie=signedIn.headers.get('set-cookie').split(';')[0];
  assert.equal((await post('request-access',{email:'missing-account@example.test'})).status,202);
  assert.equal((await post('request-access',{email})).status,202);
  const reset=await readMail();
  assert.equal((await post('confirm-access',{token:reset.token,password:original})).status,200);
  assert.equal((await (await fetch(url+'session',{headers:{Cookie:cookie}})).json()).user,null);
});
