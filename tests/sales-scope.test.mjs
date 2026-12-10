import { createServer } from 'node:http';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('sales sessions can read only their assigned branch and SR', async t => {
  delete process.env.AR_DATABASE_URL;
  delete process.env.VERCEL;
  process.env.AR_LOCAL_DEMO = '1';
  const {default:handler}=await import('../api/index.js');
  const server=createServer(handler);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  const request=(path,cookie,body)=>fetch(base+path,{
    redirect:'manual',
    method:body?'POST':'GET',
    headers:{...(cookie?{cookie}:{}),...(body?{Origin:base,'Content-Type':body instanceof URLSearchParams?'application/x-www-form-urlencoded':'application/json'}:{})},
    ...(body?{body:body instanceof URLSearchParams?body:JSON.stringify(body)}:{}),
  });
  const login=async(username,password)=>{
    const response=await request('/login',null,new URLSearchParams({username,password}));
    assert.equal(response.status,303);
    return response.headers.get('set-cookie').split(';')[0];
  };
  const admin=await login('admin123','admin123');
  const old=await login('user123','user123');
  assert.equal((await request('/report',old)).status,403);
  assert.equal((await request('/report',null)).status,303);
  const create=(username,branch,sales)=>request('/users',admin,new URLSearchParams({username,password:'test-unique-passphrase',branch,sales}));
  assert.equal((await create('sales-a','010','sra')).status,200);
  assert.equal((await create('sales-b','020','sra')).status,200);
  const a=await login('sales-a','test-unique-passphrase');
  const b=await login('sales-b','test-unique-passphrase');
  const row=(CABANG,SLS,CUSTNAME)=>({CABANG,SLS,CUSTNAME,SLSNAME:'Sales',AGE:30,AMOUNT:100,BALANCE:50,INVOICE:'000123'});
  assert.equal((await request('/report',admin,{branch:'010',sales:'SRA',rows:[row('020','SRA','wrong')]})).status,400);
  for (const [branch,sales,name] of [['010','SRA','Private A'],['020','SRA','Private B'],['010','SRB','Private C']]) {
    assert.equal((await request('/report',admin,{branch,sales,rows:[row(branch,sales,name)]})).status,204);
  }
  assert.equal((await request('/report',a,{branch:'020',sales:'SRA',rows:[row('020','SRA','overwrite')]})).status,403);
  assert.equal((await request('/users',a)).status,403);
  for (const [session,name] of [[a,'Private A'],[b,'Private B']]) {
    const response=await request('/report?branch=020&sales=SRB',session);
    assert.equal(response.status,200);
    assert.equal(response.headers.get('cache-control'),'private, no-store');
    const rows=await response.json();
    assert.deepEqual(rows.map(row=>row.CUSTNAME),[name]);
    assert.equal(rows[0].INVOICE,'000123');
  }
  assert.equal((await request('/users',admin,new URLSearchParams({scopeAccount:'sales-a',branch:'010',sales:'SRB'}))).status,200);
  assert.equal((await request('/report',a)).status,303);
  const reassigned=await login('sales-a','test-unique-passphrase');
  assert.deepEqual((await (await request('/report',reassigned)).json()).map(row=>row.CUSTNAME),['Private C']);
});
