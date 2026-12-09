import { createHash } from 'node:crypto';

export async function isBreached(password,send=fetch){
  const hash=createHash('sha1').update(password,'utf8').digest('hex').toUpperCase();
  const prefix=hash.slice(0,5);
  const suffix=hash.slice(5);
  const response=await send('https://api.pwnedpasswords.com/range/'+prefix,{
    headers:{'Add-Padding':'true'},
    signal:AbortSignal.timeout(3000),
    redirect:'error'
  });
  if(!response.ok)throw new Error('Password screening unavailable');
  return (await response.text()).split(/\r?\n/).some(line=>{
    const [candidate,count]=line.split(':');
    return candidate===suffix&&Number(count)>0;
  });
}
