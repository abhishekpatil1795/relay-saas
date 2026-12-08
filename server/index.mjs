import {createApp} from './app.mjs';
import {database,migrate,openPool} from './db.mjs';

const port=Number(process.env.PORT??3000);
const origin=new URL(process.env.APP_ORIGIN??process.env.RENDER_EXTERNAL_URL??'http://localhost:'+port).origin;
if(!process.env.DATABASE_URL)throw new Error('DATABASE_URL is required');
const pool=openPool(process.env.DATABASE_URL);
pool.on('error',error=>console.error(JSON.stringify({event:'postgres_pool_error',code:error.code??'UNKNOWN'})));
await migrate(pool);
const server=createApp(database(pool),{origin,trustProxy:process.env.RENDER==='true'}).listen(port,'0.0.0.0',()=>console.info('Relay listening on port '+port));
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>{
  server.close(()=>void pool.end());
  setTimeout(()=>server.closeAllConnections(),8000).unref();
});
