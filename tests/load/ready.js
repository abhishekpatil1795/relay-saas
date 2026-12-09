import http from 'k6/http';
import { check,sleep } from 'k6';

export const options={
  vus:4,
  duration:'20s',
  thresholds:{http_req_failed:['rate<0.01'],http_req_duration:['p(95)<500'],checks:['rate>0.99']}
};

export default function(){
  const response=http.get((__ENV.RELAY_URL||'http://localhost:3400')+'/ready');
  check(response,{'database ready':r=>r.status===200&&r.json('database')==='connected'});
  // Stay within the production per-IP probe budget.
  sleep(2.5);
}
