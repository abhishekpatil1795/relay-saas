import { useEffect, useState, type FormEvent } from 'react';
import { Activity, ArrowDownRight, ArrowRight, BarChart3, Check, Circle, Columns3, Command, Layers3, Radio, ShieldCheck } from 'lucide-react';
import { createRoot } from 'react-dom/client';
import Workspace from './workspace';
import './style.css';

export type User = { id: string; name: string; email: string };
type Mode = 'login' | 'register' | 'request-access' | 'confirm-access';
const artColumns = [
  { name: 'Planned', count: '02', color: 'gray', cards: [['Strategy','Define launch goals','LP'], ['Research','Review customer feedback','MS']] },
  { name: 'In progress', count: '02', color: 'amber', cards: [['Design','Build the launch page','AK'], ['Product','Write onboarding copy','JT']] },
  { name: 'In review', count: '01', color: 'green', cards: [['Engineering','Check release readiness','TS']] },
];
const features = [
  { icon: Columns3, title: 'One board for the whole team', copy: 'Give each task a clear status, priority, and deadline. Switch between board and list when you need a different view.' },
  { icon: Radio, title: 'Stay in sync as work moves', copy: 'Changes appear while you work. The activity feed records who changed what, so handoffs have context.' },
  { icon: ShieldCheck, title: 'Give people the right access', copy: 'Invite editors or viewers to each project. Owners can manage membership and see live service metrics.' },
];

function Brand() {
  return <a className="wordmark" href="/" aria-label="Relay home"><img src="/relay.svg" alt="" width="34" height="34"/>Relay<span>.</span></a>;
}

function BoardPreview() {
  return <div className="preview" aria-label="Sample Relay board showing planned, in progress, and in review tasks">
    <div className="preview-top"><span><i/><i/><i/></span><span>PROJECT / PRODUCT LAUNCH</span><span className="preview-live">● LIVE</span></div>
    <div className="preview-main">
      <div className="preview-title"><div><small>WORKSPACE OVERVIEW</small><strong>Product launch</strong></div><span className="preview-chip">Board view</span></div>
      <div className="preview-columns">{artColumns.map(column=><div className="preview-column" key={column.name}>
        <div className="preview-lane"><i className={column.color}/>{column.name}<small>{column.count}</small></div>
        {column.cards.map(([label,title,initials])=><div className="preview-task" key={title}>
          <span>{label}</span><strong>{title}</strong><div><span>•••</span><i>{initials}</i></div>
        </div>)}
      </div>)}</div>
      <div className="preview-foot"><Activity size={13}/> 5 tasks on this board</div>
    </div>
  </div>;
}

function Landing({mode,onOpen,onClose,onAuth}:{mode:Mode|null; onOpen:(mode:Mode)=>void;onClose:()=>void;onAuth:(user:User|null)=>void}) {
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [emailAccess,setEmailAccess]=useState(false);
  useEffect(()=>{setError('');setNotice('')},[mode]);
  useEffect(()=>{void fetch('/api/auth/config').then(r=>r.json()).then(config=>setEmailAccess(config.emailAccess===true)).catch(()=>{})},[]);
  useEffect(()=>{
    if(!mode)return;
    const dialog=document.querySelector<HTMLDialogElement>('#auth-dialog');
    if(dialog&&!dialog.open)dialog.showModal();
  },[mode]);

  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values=Object.fromEntries(new FormData(e.currentTarget));
    if(mode==='confirm-access')values.token=new URLSearchParams(location.hash.slice(1)).get('access')??'';
    setBusy(true);setError('');
    try {
      const response=await fetch('/api/auth/'+mode,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(values)});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||'Sign-in failed.');
      if(mode==='confirm-access'){
        history.replaceState(null,'',location.pathname+location.search);
        onAuth(null);
        onOpen('login');
      }else if(data.user)onAuth(data.user);
      else setNotice(data.message);
    } catch(error) {setError(error instanceof Error?error.message:'Something went wrong. Try again.');}
    finally {setBusy(false);}
  }

  return <div className="landing">
    <header className="landing-nav"><Brand/><nav aria-label="Main navigation"><a href="#features">Features</a><a href="/docs">API docs</a></nav><div><button className="landing-link" onClick={()=>onOpen('login')}>Sign in</button><button className="cta compact" onClick={()=>onOpen('register')}>Get started <ArrowRight size={15}/></button></div></header>
    <main>
      <section className="hero"><div className="hero-inner"><div className="hero-content">
        <span className="hero-kicker"><span/> PROJECT MANAGEMENT FOR SMALL TEAMS</span>
        <h1>One place to<br/>move work<br/><em>forward.</em></h1>
        <p>Plan projects, track tasks, and see what changed. Relay keeps the team on the same page from first draft to launch.</p>
        <div className="hero-actions"><button className="cta" onClick={()=>onOpen('register')}>Create a workspace <ArrowRight size={18}/></button><a href="#features">See what’s inside <ArrowDownRight size={17}/></a></div>
      </div><div className="hero-art"><div className="art-orbit orbit-outer"/><div className="art-orbit orbit-inner"/><div className="art-mark"><Command size={21}/></div><BoardPreview/><span className="art-caption">A SAMPLE PROJECT BOARD</span></div></div></section>
      <section className="features" id="features"><div className="feature-top"><span className="section-kicker"><span/> INSIDE RELAY</span><h2>From the first task<br/>to the final handoff.</h2></div><div className="feature-grid">{features.map(({icon:Icon,title,copy})=><article key={title}><span className="feature-icon"><Icon size={23}/></span><h3>{title}</h3><p>{copy}</p></article>)}</div></section>
    </main>
    <footer className="landing-footer"><Brand/><span>Project planning, task tracking, and team updates.</span><a href="/docs">API documentation</a></footer>
    {mode&&<dialog id="auth-dialog" aria-labelledby="auth-title" onCancel={onClose}>
      <div className="auth-head"><img src="/relay.svg" alt="" width="40" height="40"/><button aria-label="Close" onClick={onClose}>×</button></div>
      <h2 id="auth-title">{mode==='register'?'Create your Relay account':mode==='request-access'?'Request a password link':mode==='confirm-access'?'Set your password':'Welcome back'}</h2>
      <p>{mode==='register'?'Use an email and password to set up your workspace.':mode==='request-access'?'Enter the email you use for Relay.':mode==='confirm-access'?'This confirms your email address and replaces your previous password.':'Sign in to open your projects.'}</p>
      <form key={mode} onSubmit={submit}>
        {error&&<div className="alert error" role="alert">{error}</div>}
        {notice&&<p role="status">{notice}</p>}
        {mode==='register'&&<label>Name<input name="name" required minLength={2} maxLength={60} autoComplete="name"/></label>}
        {mode!=='confirm-access'&&<label>Email<input name="email" type="email" required maxLength={254} autoComplete="username"/></label>}
        {mode!=='request-access'&&<label>Password<input name="password" type="password" required minLength={mode==='login'?1:12} maxLength={128} autoComplete={mode==='login'?'current-password':'new-password'}/></label>}
        {mode==='register'&&<small>Use at least 12 characters.</small>}
        <button className="primary auth-submit" disabled={busy}>{busy?'Working…':mode==='register'?'Create account':mode==='request-access'?'Email me a link':mode==='confirm-access'?'Set password':'Sign in'} <ArrowRight size={16}/></button>
      </form>
      {mode==='login'&&emailAccess&&<p className="auth-switch"><button onClick={()=>onOpen('request-access')}>Forgot your password or need to confirm your email?</button></p>}
      <p className="auth-switch"><button onClick={()=>onOpen(mode==='login'?'register':'login')}>{mode==='login'?'Create an account':'Back to sign in'}</button></p>
    </dialog>}
  </div>;
}

const apiRoutes=[
  ['GET','/health','Readiness probe'],['GET / POST','/workspaces','List or create projects'],['GET','/state','Tasks, events, and members'],['GET / POST','/tasks','List or create tasks'],
  ['PATCH / DELETE','/tasks/{id}','Change or delete a task'],['GET','/events','Live event stream'],['POST','/invites','Issue an invitation'],['POST','/join','Use an invitation'],['DELETE','/members/{id}','Remove a member'],['GET','/monitoring','Inspect workspace metrics']
];
function Docs() {
  return <div className="docs"><header><Brand/><a href="/">Back to Relay</a></header><main><span className="section-kicker"><span/> DEVELOPER REFERENCE</span><h1>Relay REST API</h1><p>Manage workspaces and tasks, consume live updates, and inspect operational data.</p><a className="primary" href="/openapi.json" download>Download OpenAPI</a><h2>Authentication</h2><p>Register or sign in at <code>/api/auth/register</code> or <code>/api/auth/login</code>. The server sets an HTTP-only session cookie. Browser requests on the same origin send it automatically. Writes require the matching <code>Origin</code> header. Requests with bodies use JSON.</p><h2>Endpoints</h2><p>Base path <code>/api/v1</code>. Workspace resources require <code>?workspace=UUID</code>.</p><table><thead><tr><th>Method</th><th>Path</th><th>Purpose</th></tr></thead><tbody>{apiRoutes.map(([method,path,purpose])=><tr key={path}><td>{method}</td><td><code>{path}</code></td><td>{purpose}</td></tr>)}</tbody></table><h2>Task versions and live events</h2><p>Send the current integer version as <code>If-Match</code> when editing or deleting a task. On HTTP 409, reload the task before retrying. The event stream uses Server-Sent Events with <code>Last-Event-ID</code> to resume. Refetch state on an update.</p></main></div>;
}
function App(){
  const [user,setUser]=useState<User|null>(null),[mode,setMode]=useState<Mode|null>(()=>new URLSearchParams(location.hash.slice(1)).has('access')?'confirm-access':null),[ready,setReady]=useState(false),[sessionError,setSessionError]=useState(false);
  const load=()=>{setSessionError(false);return fetch('/api/auth/session').then(r=>{if(!r.ok)throw Error();return r.json()}).then(d=>setUser(d.user)).catch(()=>setSessionError(true)).finally(()=>setReady(true));};
  useEffect(()=>{if(location.pathname!=='/docs')void load();},[]);
  if(location.pathname==='/docs')return <Docs/>;
  if(!ready)return <div className="startup"><img width="40" src="/relay.svg" alt="Relay"/><p>Opening Relay…</p></div>;
  if(sessionError)return <div className="startup"><img width="40" src="/relay.svg" alt="Relay"/><p>Relay couldn’t connect. Please try again.</p><button className="primary" onClick={()=>void load()}>Retry</button></div>;
  if(user&&mode!=='confirm-access')return <Workspace user={user} onLogout={async()=>{
    const response=await fetch('/api/auth/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
    if(!response.ok)throw Error('Could not sign out. Try again.');
    setUser(null);setMode(null);
  }}/>;
  return <Landing mode={mode} onOpen={setMode} onClose={()=>setMode(null)} onAuth={u=>{setUser(u);setMode(null)}}/>;
}
createRoot(document.getElementById('root')!).render(<App/>);
