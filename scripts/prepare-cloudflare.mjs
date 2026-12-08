import fs from 'node:fs';
const required=['CLOUDFLARE_DATABASE_ID','ACCESS_ISSUER','ACCESS_AUDIENCE'];
for(const name of required)if(!process.env[name])throw new Error('Missing '+name);
const config=JSON.parse(fs.readFileSync('dist/server/wrangler.json','utf8'));
config.name='relay-saas';config.workers_dev=true;config.preview_urls=false;
config.d1_databases=[{binding:'DB',database_name:'relay',database_id:process.env.CLOUDFLARE_DATABASE_ID,migrations_dir:'../../drizzle'}];
config.vars={...config.vars,AUTH_MODE:'cloudflare-access',ACCESS_ISSUER:process.env.ACCESS_ISSUER,ACCESS_AUDIENCE:process.env.ACCESS_AUDIENCE};
config.observability={enabled:true};
fs.writeFileSync('dist/server/wrangler.json',JSON.stringify(config,null,2));
