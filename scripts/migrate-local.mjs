import { spawnSync } from 'node:child_process';
// Wrangler's migration ledger makes repeated local/container startup safe.
const args=['--import','./scripts/sites-env.mjs','./node_modules/wrangler/bin/wrangler.js','d1','migrations','apply','DB','--local','--config','dist/server/wrangler.json','--persist-to','.wrangler/state'];
const result=spawnSync(process.execPath,args,{stdio:'inherit',env:process.env});process.exit(result.status??1);
