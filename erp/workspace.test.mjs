import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { localDatabase } from './database.mjs';
import { createERP } from './application.mjs';
import { salaryBreakdown } from './employee-pdf.mjs';
import { PDFDocument } from 'pdf-lib';

import { initializeDatabase } from './schema.mjs';

async function setup(t, hosted = false) {
  const db = localDatabase(':memory:');
  if (hosted) {
    await initializeDatabase(db);
    await db.exec(`DROP TABLE partner_loans; DROP TABLE personal_loans;
      DELETE FROM erp_schema WHERE version>3;
      INSERT INTO bank_opening VALUES(1,'2025-01-01',125000);`);
  }
  const server = createServer().listen(0,'127.0.0.1');
  t.after(() => server.close());
  await once(server,'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  server.on('request',await createERP({db,demo:true,origin,hosted}));
  const request = async (path,method='GET',body,cookie='') => fetch(origin+'/api/'+path,{
    method, headers: {cookie,origin,'Content-Type':'application/json'},body:JSON.stringify(body),
  });
  const login = async (username,password) => {
    const res = await request('login','POST',{username,password});
    assert.equal(res.status,200);
    const cookie = res.headers.get('set-cookie').split(';')[0];
    return (path,method,body) => request(path,method,body,cookie);
  };
  const current = process.env.ERP_ADMIN_PASSWORD ?? 'QualitxDemo!2026';
  return {db,request,login,current,admin:await login('admin',current)};
}
const state = 'state?month=2025-01';

test('opening debt, withdrawals and repayments are separate from settlement', async t => {
  const {admin} = await setup(t);
  await admin('bank/opening','PUT',{date:'2025-01-01',amount:100000});
  const read = async () => (await admin(state)).json();
  const original = await read();
  const post = async (kind,amount,date,partner='Hamza') =>
    (await admin('bank/loans','POST',{kind,amount,date,partner})).status;
  assert.equal(await post('Opening debt',20000,'2024-12-01'),201);
  assert.equal((await read()).bank.currentBalance,100000);
  assert.equal(await post('Withdrawal',10000,'2025-01-03'),201);
  assert.equal(await post('Repayment',25000,'2025-01-04'),201);
  assert.equal(await post('Repayment',1,'2025-01-04','Abdul Rehman'),400);
  assert.equal(await post('Repayment',6000,'2025-01-02'),400);
  const after = await read();
  assert.equal(after.bank.currentBalance,115000);
  assert.equal(after.bank.loans.length,3);
  assert.equal(after.bank.movements.length,2);
  assert.deepEqual(after.settlement,original.settlement);
  const voidEntry = id => admin('bank/loans/'+id+'/void','POST',{reason:'Correction'});
  assert.equal((await voidEntry(2)).status,400);
  assert.equal((await voidEntry(3)).status,200);
  assert.equal((await read()).bank.currentBalance,90000);
  assert.equal((await read()).bank.loans[0].voidBy,'admin');
});
test('password and role changes revoke sessions and protect primary admin',async t => {
  const {admin,login,current,request} = await setup(t);
  const password = 'temporary-test-password';
  const updated = 'different-test-password';
  const res = await admin('users','POST',{name:'Test User',username:'tester',password,role:'user'});
  const {id} = await res.json();
  const user = await login('tester',password);
  const route = 'users/'+id;
  assert.equal((await user('users/0/password','PUT',{password})).status,403);
  assert.equal((await user('bank/loans','POST',{})).status,403);
  assert.equal((await user('employees/1/experience','POST',{})).status,403);
  assert.equal((await user(route+'/password','PUT',{current:'incorrect',password:updated})).status,400);
  assert.equal((await admin(route+'/password','PUT',{password:updated})).status,200);
  assert.equal((await user(state)).status,401);
  const second = await login('tester',updated);
  assert.equal((await admin(route,'PUT',{name:'Manager',role:'admin'})).status,200);
  assert.equal((await second(state)).status,401);
  assert.equal((await admin('users/0/password','PUT',{password:updated,current})).status,200);
  assert.equal((await admin(state)).status,401);
  assert.equal((await request('login','POST',{username:'admin',password:current})).status,401);
  const primary = await login('admin',updated);
  assert.equal((await (await primary(state)).json()).accounts.length,2);
});
test('PDFs use the employee and require recorded pay periods',async t => {
  const {db,admin} = await setup(t);
  await db.exec("INSERT INTO employees VALUES(1,'Test','Person',50000,'2020-01-01',0,'Active')");
  const data = {designation:'QA Engineer',start:'2020-01-01',month:'2025-01',count:1};
  const pdf = kind => admin('employees/1/'+kind,'POST',data);
  data.current = false;
  assert.equal((await pdf('experience')).status,400);
  data.end = '2024-12-15';
  assert.equal((await pdf('experience')).status,200);
  data.current = true;
  delete data.end;
  assert.equal((await pdf('salary')).status,400);
  await db.exec("INSERT INTO salary_payouts VALUES('2025-01',1,'Test Person','2025-02-01',50000,1000,500,1)");
  for (const kind of ['experience','salary']) {
    const r = await pdf(kind);
    assert.equal(r.status,200);
    assert.equal(r.headers.get('content-type'),'application/pdf');
    assert.equal((await PDFDocument.load(await r.arrayBuffer())).getPageCount(),1);
  }
});

test('salary includes fuel exactly once and total is before loan deductions', () => {
  assert.deepEqual(salaryBreakdown({salary:75000, bonus:2000, loan:3000}), [70000,5000,2000,77000]);
  assert.deepEqual(salaryBreakdown({salary:5000, bonus:0}), [0,5000,0,5000]);
});

test('personal loans in both directions stay separate from company finances', async t => {
  const {admin,login} = await setup(t);
  const read = async () => (await admin(state)).json();
  const before = await read();
  const post = async (partner,kind,amount,date='2025-01-02') =>
    (await admin('personal/loans','POST',{partner,kind,amount,date})).status;
  assert.equal(await post('Hamza','Loan',12000),201);
  assert.equal(await post('Abdul Rehman','Loan',2000),201);
  assert.equal(await post('Hamza','Repayment',4000),201);
  assert.equal(await post('Hamza','Repayment',1,'2025-01-01'),400);
  assert.equal(await post('Abdul Rehman','Repayment',2001),400);
  assert.equal((await admin('personal/loans/1/void','POST',{reason:'Correction'})).status,400);
  assert.equal((await admin('personal/loans/2/void','POST',{reason:'Correction'})).status,200);
  const after = await read();
  assert.equal(after.personalLoans.length,3);
  assert.equal(after.personalLoans[1].voidReason,'Correction');
  assert.deepEqual(after.bank,before.bank);
  assert.deepEqual(after.settlement,before.settlement);
  const password = 'test-only-local-password';
  await admin('users','POST',{name:'Test',username:'limited',role:'user',password});
  const limited = await login('limited',password);
  assert.equal((await limited('personal/loans','POST',{})).status,403);
  assert.equal((await (await limited(state)).json()).personalLoans,undefined);
});

test('hosted version 3 serves bank balances without creating or using loan tables', async t => {
  const {db,admin} = await setup(t,true);
  const result = await (await admin(state)).json();
  assert.equal(result.bank.currentBalance,125000);
  assert.equal(result.bank.loans,null);
  assert.equal(result.personalLoans,null);
  for (const endpoint of ['bank','personal']) {
    assert.equal((await admin(endpoint+'/loans','POST',{})).status,409);
  }
  assert.equal((await db.get('SELECT MAX(version) AS v FROM erp_schema')).v,3);
  assert.deepEqual(await db.all("SELECT name FROM sqlite_schema WHERE name IN ('personal_loans','partner_loans')"),[]);
});
