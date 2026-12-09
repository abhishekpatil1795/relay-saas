import { defineConfig } from '@playwright/test';

const port=Number(process.env.RELAY_E2E_PORT??3410);
const baseURL='http://localhost:'+port;
export default defineConfig({
  testDir:'./tests/browser',
  use:{baseURL,browserName:'chromium'},
  webServer:{
    command:'node server/demo.mjs',
    url:baseURL+'/ready',
    env:{PORT:String(port),RELAY_DEMO_DIRECTORY:':memory:'},
    timeout:30000
  }
});
