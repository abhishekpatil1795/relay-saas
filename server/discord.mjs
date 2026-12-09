export function createDiscordDelivery(db,{workspace,url,send=fetch}){
  if(!workspace&&!url)return null;
  if(!workspace||!url)throw new Error('Set both DISCORD_WORKSPACE_ID and DISCORD_WEBHOOK_URL');
  const target=new URL(url);
  if(target.origin!=='https://discord.com'||!/^\/api\/webhooks\/\d{16,22}\/[\w-]{40,180}$/.test(target.pathname)||target.search||target.hash||target.username||target.password)
    throw new Error('DISCORD_WEBHOOK_URL must be a Discord webhook endpoint');
  let busy=false;
  let retryAt=0;
  const query=(sql,...values)=>db.prepare(sql).bind(...values);
  return async function deliver(){
    if(busy||Date.now()<retryAt)return;
    busy=true;
    try{
      await query('INSERT INTO discord_delivery (workspace_id,delivered_through) SELECT w.id,COALESCE((SELECT MAX(id) FROM events WHERE workspace_id=w.id),0) FROM workspaces w WHERE w.id=? ON CONFLICT DO NOTHING',workspace).run();
      const rows=await query('SELECT e.id,e.actor,e.message FROM events e JOIN discord_delivery d ON e.workspace_id=d.workspace_id WHERE e.workspace_id=? AND e.id>d.delivered_through ORDER BY e.id LIMIT 10',workspace).all();
      for(const row of rows.results){
        const response=await send(target,{
          method:'POST',redirect:'error',
          headers:{'Content-Type':'application/json'},
          signal:AbortSignal.timeout(5000),
          body:JSON.stringify({content:(row.actor+' '+row.message).slice(0,1800),allowed_mentions:{parse:[]}})
        });
        if(!response.ok){
          const retry=Number(response.headers.get('Retry-After')??0);
          retryAt=Date.now()+Math.max(30000,Number.isFinite(retry)?Math.min(retry,600)*1000:0);
          console.error(JSON.stringify({event:'discord_delivery_failed',status:response.status}));
          return;
        }
        await query('UPDATE discord_delivery SET delivered_through=GREATEST(delivered_through,?) WHERE workspace_id=?',row.id,workspace).run();
      }
    }catch{
      retryAt=Date.now()+30000;
      console.error(JSON.stringify({event:'discord_delivery_failed'}));
    }finally{busy=false}
  };
}
