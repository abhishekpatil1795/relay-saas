import fs from 'node:fs';
const filename='dist/server/wrangler.json';const config=JSON.parse(fs.readFileSync(filename,'utf8'));
for(const binding of config.d1_databases||[])binding.migrations_dir='../../drizzle';
fs.writeFileSync(filename,JSON.stringify(config,null,2));
