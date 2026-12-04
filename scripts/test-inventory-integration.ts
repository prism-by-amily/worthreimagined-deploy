// Only run via inventory-dev.mjs against the isolated, expiring development branch.
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { Pool } from "@neondatabase/serverless";

assert.equal(process.env.WORTH_INVENTORY_TEST_ALLOW_WRITES,"1","Explicitly allow temporary development fixtures");
assert.equal(process.env.WORTH_INVENTORY_TEST_BRANCH,"br-weathered-tree-bj1nbvt4","Tests require the isolated inventory branch");
assert(new URL(process.env.DATABASE_URL!).hostname.startsWith("ep-rough-thunder-bj6lpq2a"),"Never run this suite against production");
const base=process.env.WORTH_TEST_URL??"http://localhost:3200";
assert(["localhost","127.0.0.1"].includes(new URL(base).hostname));
const pool=new Pool({connectionString:process.env.DATABASE_URL});
const runId=randomUUID(); const users:string[]=[];

function client(){
  const jar=new Map<string,string>();
  return {async request(path:string,method="GET",body?:unknown,key?:string,origin=base){
    const response=await fetch(base+path,{method,redirect:"manual",headers:{Origin:origin,Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join("; "),...(body===undefined?{}:{"Content-Type":"application/json"}),...(key?{"Idempotency-Key":key}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
    for(const header of response.headers.getSetCookie()){const pair=header.split(";",1)[0];const i=pair.indexOf("=");if(i>0)jar.set(pair.slice(0,i),pair.slice(i+1));}
    const raw=await response.text();let data;try{data=JSON.parse(raw);}catch{data=null;}
    return {status:response.status,data,raw};
  }};
}
type Client=ReturnType<typeof client>;
async function ok(agent:Client,path:string,method="GET",body?:unknown,key?:string){const r=await agent.request(path,method,body,key);assert(r.status>=200&&r.status<300,`${method} ${path}: ${r.status} ${r.data?.error??""}`);return r.data;}
const product=(name:string)=>({name,brand:"Development fixture",categoryName:null,categoryId:null,barcode:null,packagingType:"Bottle",trackingMode:"PACKAGED",quantityPerContainer:"1",unit:"L",storageType:"AMBIENT",storageInstructions:null,temperatureCheckRequired:false,minimumDeliveryTemperature:null,maximumDeliveryTemperature:null,manufacturerOpeningInstructions:null,openingLifeHours:null,openingRuleVerification:"UNKNOWN",safetyEvidence:null,allergens:null,allergenVerification:"UNKNOWN",minimumStockLevel:null});
const date=(days:number)=>new Date(Date.now()+days*86400000).toISOString().slice(0,10);

async function main(){
  const owner=client(),outsider=client(),member=client();
  const anon=await client().request("/api/inventory/overview");assert.equal(anon.status,401);
  const accounts=[];
  for(const [index,agent] of [owner,outsider,member].entries()){
    const data=await ok(agent,"/api/auth/sign-up/email","POST",{name:"Inventory integration fixture",email:`worth-stock-${runId}-${index}@example.com`,password:`${randomBytes(24).toString("base64url")}aA1!`});
    users.push(data.user.id);accounts.push(data.user.id);
  }
  const unselectedInventory=await owner.request("/inventory");assert.equal(unselectedInventory.status,200);assert(unselectedInventory.raw.includes("Choose a restaurant"));
  async function setup(agent:Client,suffix:string){
    const org=await ok(agent,"/api/organisations","POST",{name:`Inventory test ${runId} ${suffix}`});
    const {location}=await ok(agent,"/api/restaurant-locations","POST",{organisationId:org.organisation.id,name:`Restaurant ${suffix}`});
    await ok(agent,"/api/active-location","PUT",{locationId:location.id});
    const {storage}=await ok(agent,"/api/storage-locations","POST",{name:"Pantry",type:"AMBIENT",quarantine:false});
    const {storage:hold}=await ok(agent,"/api/storage-locations","POST",{name:"Quarantine pantry",type:"AMBIENT",quarantine:true});
    const {supplier}=await ok(agent,"/api/suppliers","POST",{name:`Supplier ${suffix}`});
    const {product:p}=await ok(agent,"/api/products","POST",product(`Orange juice ${suffix}`));
    return {organisationId:org.organisation.id,locationId:location.id,storageId:storage.id,holdId:hold.id,supplierId:supplier.id,productId:p.id};
  }
  const a=await setup(owner,"A"),b=await setup(outsider,"B");
  const batch=(overrides:Record<string,unknown>={})=>({product:{id:a.productId},trackingMode:"PACKAGED",unit:"L",manufacturerBatchNumber:"OJ-123",missingBatchReason:null,quantityQuality:"VERIFIED",quantityPerContainer:"1",receivedContainerCount:10,acceptedContainerCount:10,rejectedContainerCount:0,quarantinedContainerCount:0,receivedQuantity:null,acceptedQuantity:null,rejectedQuantity:null,quarantinedQuantity:null,dateType:"USE_BY",printedExpiryDate:date(3),missingDateReason:null,storageLocationId:a.storageId,quarantineStorageLocationId:null,packagingCondition:"INTACT",deliveryTemperature:null,dispositionReason:null,qualityReviewNote:null,cost:{basis:"PER_CONTAINER",amount:"1.20",currency:"GBP"},...overrides});
  const receipt=(batches=[batch()])=>({expectedLocationId:a.locationId,supplier:{id:a.supplierId},receivedAt:new Date().toISOString(),invoiceReference:`INV-${runId}`,notes:null,batches});
  const register=(payload=receipt(),key=randomUUID())=>ok(owner,"/api/stock-registrations","POST",payload,key);
  const snapshot=async()=>{const x=await pool.query('SELECT (SELECT count(*)::int FROM stock_receipts WHERE organisation_id=$1) receipts,(SELECT count(*)::int FROM inventory_batches WHERE organisation_id=$1) batches,(SELECT count(*)::int FROM stock_movements WHERE organisation_id=$1) movements',[a.organisationId]);return x.rows[0];};
  const first=await register();assert.equal(first.containerCount,10);assert.equal(first.batchIds.length,1);
  const containerRows=await pool.query('SELECT serial,remaining_quantity::text FROM inventory_containers WHERE batch_id=$1',[first.batchIds[0]]);
  assert.equal(containerRows.rows.length,10);assert.equal(new Set(containerRows.rows.map(r=>r.serial)).size,10);assert(containerRows.rows.every(r=>Number(r.remaining_quantity)===1000));
  const initialOverview=await ok(owner,"/api/inventory/overview");assert.equal(initialOverview.summary.totalStockBatches.value.batches,1);assert.equal(initialOverview.summary.totalStockBatches.value.uniqueProducts,1);assert.equal(initialOverview.summary.inventoryValue.value.knownValue.minorUnits,"1200");
  const inventory=await owner.request("/inventory");assert.equal(inventory.status,200);assert(inventory.raw.includes("Orange juice A"));assert(inventory.raw.includes("Product details"));assert(inventory.raw.includes("10 l"));assert(inventory.raw.includes("£12.00"));assert(inventory.raw.includes("Unknown"));assert(!inventory.raw.includes("Verified no declared allergens"));
  const emptySearch=await owner.request("/inventory?q=no-such-product");assert.equal(emptySearch.status,200);assert(emptySearch.raw.includes("No matching stock"));assert(!emptySearch.raw.includes("Orange juice A"));
  const oversizedPage=await owner.request("/inventory?page=999999");assert.equal(oversizedPage.status,200);assert(oversizedPage.raw.includes("Orange juice A"));
  const outsiderInventory=await outsider.request("/inventory");assert.equal(outsiderInventory.status,200);assert(outsiderInventory.raw.includes("No stock registered yet"));assert(!outsiderInventory.raw.includes("Orange juice A"));
  console.log("PASS inventory page: product details, quantity, cost, search, page clamping and restaurant isolation");
  console.log("PASS ten bottles: one batch, ten serials, exact quantity and £12 usable value");
  const retriedPayload=receipt(),key=randomUUID();
  const retries=await Promise.all(Array.from({length:4},()=>register(retriedPayload,key)));
  assert.equal(new Set(retries.map(r=>r.receiptId)).size,1);
  const conflict=await owner.request("/api/stock-registrations","POST",{...retriedPayload,notes:"different payload"},key);assert.equal(conflict.status,409);
  console.log("PASS concurrent retry idempotency and conflicting payload rejection");
  const two=await register(receipt([batch({printedExpiryDate:date(4)}),batch({manufacturerBatchNumber:"OJ-456",printedExpiryDate:date(5)})]));assert.equal(two.batchIds.length,2);
  const draftProduct=product(`Inline draft ${runId}`);
  const drafted=await register(receipt([batch({product:{draft:draftProduct}}),batch({product:{draft:draftProduct},manufacturerBatchNumber:"second"})]));
  const draftIds=await pool.query('SELECT count(DISTINCT product_id)::int n FROM inventory_batches WHERE receipt_id=$1',[drafted.receiptId]);assert.equal(draftIds.rows[0].n,1);
  console.log("PASS separate lots/dates and one catalogue product for repeated inline drafts");
  const before=await snapshot();
  const invalid=await owner.request("/api/stock-registrations","POST",receipt([batch({receivedContainerCount:-1})]),randomUUID());assert.equal(invalid.status,422);assert.deepEqual(await snapshot(),before);
  const rejected=await register(receipt([batch({acceptedContainerCount:0,rejectedContainerCount:10,storageLocationId:null,dispositionReason:"Rejected packaging"})]));assert.equal(rejected.containerCount,0);
  const partial=await register(receipt([batch({acceptedContainerCount:6,rejectedContainerCount:3,quarantinedContainerCount:1,quarantineStorageLocationId:a.holdId,dispositionReason:"Three rejected, one held"})]));assert.equal(partial.containerCount,7);
  const held=await register(receipt([batch({acceptedContainerCount:0,quarantinedContainerCount:10,storageLocationId:null,quarantineStorageLocationId:a.holdId,dispositionReason:"Awaiting checks"})]));assert.equal(held.containerCount,10);
  const quarantinedPage=await owner.request("/inventory?filter=quarantined");assert.equal(quarantinedPage.status,200);assert(quarantinedPage.raw.includes(held.batchCodes[0]));assert(quarantinedPage.raw.includes(partial.batchCodes[0]));assert(!quarantinedPage.raw.includes(first.batchCodes[0]));
  const rejectedPage=await owner.request("/inventory?filter=rejected");assert.equal(rejectedPage.status,200);assert(rejectedPage.raw.includes(rejected.batchCodes[0]));assert(!rejectedPage.raw.includes(held.batchCodes[0]));
  const acceptedPage=await owner.request("/inventory?filter=accepted");assert.equal(acceptedPage.status,200);assert(acceptedPage.raw.includes(first.batchCodes[0]));assert(!acceptedPage.raw.includes(held.batchCodes[0]));assert(!acceptedPage.raw.includes(rejected.batchCodes[0]));
  console.log("PASS inventory filters separate accepted, quarantined and rejected stock");
  const heldOverview=await ok(owner,"/api/inventory/overview");assert(heldOverview.summary.totalStockBatches.value.batches>0);
  assert.equal((await pool.query('SELECT bulk_available_quantity::text FROM inventory_batches WHERE id=$1',[held.batchIds[0]])).rows[0].bulk_available_quantity,"0.000000");
  console.log("PASS invalid quantities, rejected deliveries, quarantine and partial acceptance");
  const expired=await owner.request("/api/stock-registrations","POST",receipt([batch({printedExpiryDate:date(-1)})]),randomUUID());assert.equal(expired.status,422);
  await register(receipt([batch({printedExpiryDate:date(-1),acceptedContainerCount:0,rejectedContainerCount:10,storageLocationId:null,dispositionReason:"Expired use-by on delivery"})]));
  const missing=await register(receipt([batch({manufacturerBatchNumber:null,missingBatchReason:"Not supplied on packaging"})]));
  const flags=(await pool.query('SELECT verification_flags,manufacturer_batch_number FROM inventory_batches WHERE id=$1',[missing.batchIds[0]])).rows[0];assert.equal(flags.manufacturer_batch_number,null);assert(/opening/i.test(JSON.stringify(flags.verification_flags)));
  console.log("PASS expired use-by blocked; rejected history and missing safety information retained");
  const bulkProduct=await ok(owner,"/api/products","POST",{...product(`Flour ${runId}`),trackingMode:"BULK",quantityPerContainer:null,unit:"KG",packagingType:"Loose"});
  const bulk=await register(receipt([batch({product:{id:bulkProduct.product.id},trackingMode:"BULK",unit:"KG",quantityPerContainer:null,receivedContainerCount:null,acceptedContainerCount:null,rejectedContainerCount:null,quarantinedContainerCount:null,receivedQuantity:"7.25",acceptedQuantity:"6",rejectedQuantity:"1",quarantinedQuantity:"0.25",quarantineStorageLocationId:a.holdId,dispositionReason:"Partial delivery",dateType:"NOT_APPLICABLE",printedExpiryDate:null,missingDateReason:"No date applies to this labelled delivery",cost:{basis:"PER_UNIT",amount:"2",currency:"GBP"}})]));assert.equal(bulk.containerCount,0);
  const bulkRow=(await pool.query('SELECT received_quantity::text,bulk_available_quantity::text FROM inventory_batches WHERE id=$1',[bulk.batchIds[0]])).rows[0];assert.equal(Number(bulkRow.received_quantity),7250);assert.equal(Number(bulkRow.bulk_available_quantity),6000);
  const bulkPage=await owner.request("/inventory?q=Flour");assert.equal(bulkPage.status,200);assert(bulkPage.raw.includes("7.25 kg"));assert(bulkPage.raw.includes("6 kg"));assert(bulkPage.raw.replaceAll("<!-- -->", "").includes("250 g quarantined"));assert(!bulkPage.raw.includes("Orange juice A"));
  console.log("PASS bulk decimal weight without per-gram containers");
  const {storage:fridge}=await ok(owner,"/api/storage-locations","POST",{name:"Chilled storage",type:"CHILLED",quarantine:false});
  const {product:chilled}=await ok(owner,"/api/products","POST",{...product(`Chilled juice ${runId}`),storageType:"CHILLED",temperatureCheckRequired:true,minimumDeliveryTemperature:"0",maximumDeliveryTemperature:"5",safetyEvidence:"Development fixture manufacturer label limits"});
  const unsafeTemperature=await owner.request("/api/stock-registrations","POST",receipt([batch({product:{id:chilled.id},storageLocationId:fridge.id,deliveryTemperature:"6"})]),randomUUID());assert.equal(unsafeTemperature.status,422);
  await register(receipt([batch({product:{id:chilled.id},storageLocationId:fridge.id,deliveryTemperature:"4"})]));
  const {product:unchecked}=await ok(owner,"/api/products","POST",{...product(`Unchecked chilled juice ${runId}`),storageType:"CHILLED",temperatureCheckRequired:true});
  const unknownLimits=await owner.request("/api/stock-registrations","POST",receipt([batch({product:{id:unchecked.id},storageLocationId:fridge.id,deliveryTemperature:"4"})]),randomUUID());assert.equal(unknownLimits.status,422);
  console.log("PASS applicable delivery temperatures require verified limits and an in-range measurement");
  const rollbackBefore=await snapshot();const rollbackName=`Rollback ${runId}`;
  const rollback=await owner.request("/api/stock-registrations","POST",receipt([batch({product:{draft:product(rollbackName)}}),batch({storageLocationId:b.storageId})]),randomUUID());assert([404,422].includes(rollback.status));assert.deepEqual(await snapshot(),rollbackBefore);
  assert.equal((await pool.query('SELECT count(*)::int n FROM products WHERE organisation_id=$1 AND name=$2',[a.organisationId,rollbackName])).rows[0].n,0);
  await assert.rejects(pool.query('DELETE FROM stock_movements WHERE batch_id=$1',[first.batchIds[0]]),/append-only/i);
  console.log("PASS transaction rollback includes inline products; immutable movement history");
  assert.equal((await outsider.request(`/api/inventory/batches/${first.batchIds[0]}`)).status,404);
  assert.equal((await owner.request("/api/stock-registrations","POST",receipt([batch({product:{id:b.productId}})]),randomUUID())).status,404);
  await pool.query('INSERT INTO memberships(organisation_id,user_id,role) VALUES($1,$2,\'MEMBER\')',[a.organisationId,accounts[2]]);
  assert.equal((await member.request("/api/active-location","PUT",{locationId:a.locationId})).status,404);
  await ok(owner,`/api/restaurant-locations/${a.locationId}/members`,"PUT",{userId:accounts[2],canRegisterStock:true});
  await ok(member,"/api/active-location","PUT",{locationId:a.locationId});
  await ok(member,"/api/stock-registrations","POST",receipt(),randomUUID());
  const secondLocation=await ok(owner,"/api/restaurant-locations","POST",{organisationId:a.organisationId,name:"Unassigned restaurant"});
  assert.equal((await member.request("/api/active-location","PUT",{locationId:secondLocation.location.id})).status,404);
  assert.equal((await member.request(`/api/restaurant-locations/${a.locationId}/members`,"PUT",{userId:accounts[2],canRegisterStock:true})).status,403);
  await ok(owner,`/api/restaurant-locations/${a.locationId}/members`,"PUT",{userId:accounts[2],canRegisterStock:false});
  assert.equal((await member.request("/api/stock-registrations","POST",receipt(),randomUUID())).status,403);
  const readOnlyInventory=await member.request("/inventory");assert.equal(readOnlyInventory.status,200);assert(readOnlyInventory.raw.includes("Orange juice A"));
  assert.equal((await owner.request("/api/stock-registrations","POST",receipt(),randomUUID(),"https://untrusted.example")).status,403);
  console.log("PASS cross-tenant access, assigned-location permissions, revoked writes and origin checks");
  await register(receipt([batch({cost:null})]));
  const overview=await ok(owner,"/api/inventory/overview");assert.equal(overview.summary.inventoryValue.value.complete,false);assert(overview.summary.inventoryValue.value.unknownCostBatchCount>0);assert(overview.summary.urgentExpiries.value<=overview.summary.expiringSoon.value);assert.equal(overview.summary.stockAtRisk.state,"unavailable");assert.equal(overview.summary.predictedSurplus.state,"unavailable");
  const dashboard=await owner.request("/dashboard");assert.equal(dashboard.status,200);assert(dashboard.raw.includes("Known costs only"));assert(!dashboard.raw.includes("fixture-organisation"));
  console.log("PASS real dashboard aggregates, unknown cost coverage and predictions unavailable");
}

try {await main();} finally {
  await pool.end();
  for(const id of users){const result:ReturnType<typeof spawnSync>=spawnSync("neon",["neon-auth","user","delete",id,"--project-id","solitary-mountain-13405859","--branch",process.env.WORTH_INVENTORY_TEST_BRANCH!],{encoding:"utf8"});assert.equal(result.status,0,"Development test account cleanup failed");}
  console.log("CLEANUP Removed temporary Auth accounts. Append-only inventory fixtures remain only on the expiring development branch.");
}
