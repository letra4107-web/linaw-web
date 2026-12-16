import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './helpers/load-ts.mjs';
const messages = loadTs('src/lib/validationMessages.ts');
test('API rejection retains its code and field through repeated form formatting', async () => {
  const payload = { code:'OTP_EXPIRED', field:'code', error:'Provider diagnostic' };
  const {api} = loadTs('src/lib/api.ts',{
    './supabaseClient':{},'./validationMessages':messages,
  },{ fetch:async()=>({ok:false,status:400,headers:{get:name=>name==='content-type'?'application/json':'3'},json:async()=>payload}) },{
    transformSource:s=>s.replaceAll('import.meta.env',"({ VITE_API_URL:'https://api.example.test',VITE_API_COMPATIBILITY_VERSION:'3' })"),
  });
  await assert.rejects(api('/test'), error => {
    assert.equal(error.code,'OTP_EXPIRED');
    assert.equal(error.field,'code');
    assert.equal(error.status,400);
    assert.equal(error.data,payload);
    assert.equal(messages.tagalogError(error),'Nag-expire na ang verification code. Humiling ng bagong code.');
    return true;
  });
});
