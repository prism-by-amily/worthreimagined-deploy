import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
if(process.env.WORTH_STOCK_TEST_BRANCH!=='br-cold-rain-bj6nklai')throw new Error('Run through the guarded synthetic branch runner.');
const email=process.env.WORTH_STOCK_HTTP_EMAIL,password=process.env.WORTH_STOCK_HTTP_PASSWORD;
if(!email||!password)throw new Error('Set WORTH_STOCK_HTTP_EMAIL and WORTH_STOCK_HTTP_PASSWORD for a verified synthetic branch user assigned to synthetic inventory.');
const base='http://127.0.0.1:3220';
const cookies=new Map();
async function request(path,method='GET',data){
 const r=await fetch(base+path,{method,headers:{origin:base,...(data?{'content-type':'application/json'}:{}),cookie:[...cookies].map(([k,v])=>`${k}=${v}`).join('; ')},...(data?{body:JSON.stringify(data)}:{}),redirect:'manual'});
 for(const c of r.headers.getSetCookie()){const v=c.split(';')[0];const i=v.indexOf('=');cookies.set(v.slice(0,i),v.slice(i+1));}
 const raw=await r.text();let body;try{body=JSON.parse(raw)}catch{};return {status:r.status,body,raw};
}
for(const path of ['/api/stock/movements','/api/stock/balances','/api/stock/options','/api/stock/reconciliations','/api/stock/consumption','/api/stock/usage'])assert.equal((await request(path)).status,401,path);
console.log('PASS HTTP unauthenticated stock APIs return JSON 401.');
const login=await request('/api/auth/sign-in/email','POST',{email,password});assert.equal(login.status,200,login.raw);
const locations=await request('/api/restaurant-locations');assert.equal(locations.status,200,locations.raw);
const location=locations.body.locations?.[0]??locations.body.items?.[0]??locations.body[0];
if(!location||!location.name.startsWith('Synthetic'))throw new Error('Synthetic restaurant not found in response.');
assert.equal((await request('/api/active-location','PUT',{locationId:location.id})).status,200);
for(const [path,text] of [['/stock-movements','Stock movements'],['/stock-reconciliation','Physical stock checks'],['/analytics','Stock outlook'],['/inventory','Inventory'],['/expiry-management','Expiry Management'],['/redistribution','Redistribution'],['/dashboard','Dashboard']]){const page=await request(path);assert.equal(page.status,200,path);assert(page.raw.includes(text),path);assert(!page.raw.includes('app-error-panel'),path);console.log(`PASS authenticated rendered page ${path}`);}
for(const path of ['/api/stock/movements','/api/stock/balances','/api/stock/options','/api/stock/reconciliations','/api/stock/consumption','/api/stock/usage']){const r=await request(path);assert.equal(r.status,200,r.raw);assert.equal(typeof r.body,'object');}
const options=(await request('/api/stock/options')).body;
const product=options.products[0];
const create=await request('/api/stock/reconciliations','POST',{expectedLocationId:location.id,requestKey:randomUUID(),productIds:[product.id],notes:'Synthetic HTTP end-to-end stock check'});assert.equal(create.status,201,create.raw);
const id=create.body.id;const check=(await request(`/api/stock/reconciliations/${id}`)).body;
const submitBody={expectedLocationId:location.id,requestKey:randomUUID(),expectedRevision:check.revision,action:'SUBMIT',items:check.items.map(i=>({id:i.id,actualQuantity:i.expectedQuantity})),notes:check.notes};
const submit=await request(`/api/stock/reconciliations/${id}`,'POST',submitBody);assert.equal(submit.status,200,submit.raw);assert.equal((await request(`/api/stock/reconciliations/${id}`,'POST',submitBody)).status,200);
const approval={expectedLocationId:location.id,requestKey:randomUUID(),expectedRevision:submit.body.revision,action:'APPROVE',items:[],notes:check.notes};
const approved=await request(`/api/stock/reconciliations/${id}`,'POST',approval);assert.equal(approved.status,200,approved.raw);assert.equal(approved.body.status,'APPROVED');
const observations=(await request('/api/stock/consumption')).body;assert(observations.items.some(o=>o.reconciliationId===id));
console.log('PASS HTTP create, submit, idempotent retry, approve, automatic consumption observation.');
const invalidOrigin=await fetch(base+'/api/stock/reconciliations',{method:'POST',headers:{origin:'https://untrusted.invalid','content-type':'application/json',cookie:[...cookies].map(([k,v])=>`${k}=${v}`).join('; ')},body:'{}'});assert.equal(invalidOrigin.status,403);
console.log('PASS HTTP origin rejection.');
