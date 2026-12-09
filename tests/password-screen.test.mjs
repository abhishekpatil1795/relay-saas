import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {isBreached} from '../server/password-screen.mjs';

test('breach check sends only a hash prefix and ignores padding rows',async()=>{
  const password='test-fixture-not-a-real-password';
  const sha1=createHash('sha1').update(password).digest('hex').toUpperCase();
  async function mock(count){
    return isBreached(password,async(url,options)=>{
      assert.equal(url,'https://api.pwnedpasswords.com/range/'+sha1.slice(0,5));
      assert.equal(options.headers['Add-Padding'],'true');
      return new Response(sha1.slice(5)+':'+count);
    });
  }
  assert.equal(await mock(0),false);
  assert.equal(await mock(10),true);
});
