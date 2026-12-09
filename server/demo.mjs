import { createApp } from './app.mjs';
import { database,migrate } from './db.mjs';
import { openLocalDatabase } from './local-db.mjs';

const port=Number(process.env.PORT??3400);
const origin='http://localhost:'+port;
const directory=process.env.RELAY_DEMO_DIRECTORY??'.relay-demo';
const pool=openLocalDatabase(directory===':memory:'?undefined:directory);
await migrate(pool);
const server=createApp(database(pool),{origin}).listen(port,'localhost',()=>console.info('Relay demo: '+origin));
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{
  server.close(()=>void pool.end());
  setTimeout(()=>server.closeAllConnections(),2000).unref();
});
