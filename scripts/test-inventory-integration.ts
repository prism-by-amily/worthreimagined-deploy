// Only run via inventory-dev.mjs against the isolated, expiring development branch.
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { Pool } from "@neondatabase/serverless";
import { labelAppUrl, containerHref } from "../src/lib/inventory/container-labels";
import { decodeQrSvg } from "../tests/inventory/qr-decode";
import { detectCsvMapping, readStockCsv } from "../src/lib/inventory/csv-import";

assert.equal(process.env.WORTH_INVENTORY_TEST_ALLOW_WRITES,"1","Explicitly allow temporary development fixtures");
assert.equal(process.env.WORTH_INVENTORY_TEST_BRANCH,"br-weathered-tree-bj1nbvt4","Tests require the isolated inventory branch");
assert(new URL(process.env.DATABASE_URL!).hostname.startsWith("ep-rough-thunder-bj6lpq2a"),"Never run this suite against production");
const base=process.env.WORTH_TEST_URL??"http://localhost:3200";
assert(["localhost","127.0.0.1"].includes(new URL(base).hostname));
const pool=new Pool({connectionString:process.env.DATABASE_URL});
const runId=randomUUID(); const users:string[]=[];

function client(){
  const jar=new Map<string,string>();
  return {async request(path:string,method="GET",body?:unknown,key?:string,origin=base,withoutLocation=false){
    const response=await fetch(base+path,{method,redirect:"manual",headers:{Origin:origin,Cookie:[...jar].filter(([key])=>!withoutLocation||key!=="worth_location").map(([k,v])=>`${k}=${v}`).join("; "),...(body===undefined?{}:{"Content-Type":"application/json"}),...(key?{"Idempotency-Key":key}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
    for(const header of response.headers.getSetCookie()){const pair=header.split(";",1)[0];const i=pair.indexOf("=");if(i>0)jar.set(pair.slice(0,i),pair.slice(i+1));}
    const raw=await response.text();let data;try{data=JSON.parse(raw);}catch{data=null;}
    return {status:response.status,data,raw,headers:response.headers};
  }};
}
type Client=ReturnType<typeof client>;
async function ok(agent:Client,path:string,method="GET",body?:unknown,key?:string){const r=await agent.request(path,method,body,key);assert(r.status>=200&&r.status<300,`${method} ${path}: ${r.status} ${r.data?.error??""}`);return r.data;}
function notFoundPage(page:{status:number;raw:string}){assert(page.status===404||page.status===200&&page.raw.includes("NEXT_HTTP_ERROR_FALLBACK;404"));assert(!page.raw.includes("Orange juice A"));}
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
  // Staff at restaurant A: deliveries, counts and waste only.
  await pool.query('INSERT INTO location_memberships(organisation_id,restaurant_location_id,user_id,role) VALUES($1,$2,$3,\'STAFF\')',[a.organisationId,a.locationId,accounts[2]]);
  await ok(member,"/api/active-location","PUT",{locationId:a.locationId});
  await ok(member,"/api/stock-registrations","POST",receipt(),randomUUID());
  const secondLocation=await ok(owner,"/api/restaurant-locations","POST",{organisationId:a.organisationId,name:"Unassigned restaurant"});
  // Twenty physical cartons produce twenty stable labels, even when the
  // catalogue name changes after the immutable batch snapshot was captured.
  const cartons=await register(receipt([batch({receivedContainerCount:20,acceptedContainerCount:20})]));
  const cartonRows=(await pool.query('SELECT id,serial,state,opened_at,after_opening_deadline_at,remaining_quantity::text FROM inventory_containers WHERE batch_id=$1 ORDER BY serial',[cartons.batchIds[0]])).rows;
  const carton=cartonRows[0],scanPath=containerHref(carton.id),labelsPath=`/inventory/batches/${cartons.batchIds[0]}/labels`;
  assert.equal(cartonRows.length,20);
  const detail=await ok(owner,`/api/inventory/containers/${carton.id}`);
  assert.equal(detail.serial,carton.serial);assert.equal(detail.batchCode,cartons.batchCodes[0]);assert.equal(detail.productName,"Orange juice A");assert.equal(detail.state,"SEALED");
  const scanPage=await owner.request(scanPath);assert.equal(scanPage.status,200);assert(scanPage.raw.includes(carton.serial));assert(scanPage.raw.includes("Use by:"));assert(scanPage.raw.includes("Restaurant A"));
  const anonScan=await client().request(scanPath),signInTarget=`/auth/sign-in?next=${encodeURIComponent(scanPath)}`;
  assert(anonScan.status===307 ? anonScan.headers.get("location")===signInTarget : anonScan.status===200&&anonScan.raw.includes(signInTarget));assert(!anonScan.raw.includes("Orange juice A"));
  const signInPage=await client().request(`/auth/sign-in?next=${encodeURIComponent(scanPath)}`);assert.equal(signInPage.status,200);assert(signInPage.raw.includes("next="));
  assert.equal((await client().request(`/api/inventory/containers/${carton.id}`)).status,401);
  assert.equal((await outsider.request(`/api/inventory/containers/${carton.id}`)).status,404);
  notFoundPage(await outsider.request(scanPath));
  notFoundPage(await outsider.request(labelsPath));
  assert.equal((await member.request(`/api/inventory/containers/${carton.id}`)).status,200);
  // The owner can scan another authorised restaurant without changing their
  // active restaurant; a forged/irrelevant active selection cannot grant access.
  await ok(owner,"/api/active-location","PUT",{locationId:secondLocation.location.id});
  assert.equal((await owner.request(scanPath)).status,200);
  notFoundPage(await owner.request(labelsPath));
  await ok(owner,"/api/active-location","PUT",{locationId:a.locationId});
  const labelConfig=labelAppUrl(process.env.WORTH_APP_URL);
  async function checkLabels(path:string,rows:typeof cartonRows){
    const page=await owner.request(path);assert.equal(page.status,200);
    const symbols=[...page.raw.matchAll(/<svg\b[^>]*aria-label="QR for [^"]+"[\s\S]*?<\/svg>/g)].map(match=>match[0]);
    if(labelConfig.url){
      assert.equal(symbols.length,rows.length);
      const decoded=symbols.map(decodeQrSvg);
      assert.equal(new Set(decoded).size,rows.length);
      assert.deepEqual(decoded,rows.map(row=>labelConfig.url+containerHref(row.id)));
      for(const row of rows)assert(page.raw.includes(row.serial));
      assert(page.raw.includes("Print labels"));assert(!decoded.some(url=>url?.includes("localhost")));
    }else{assert.equal(symbols.length,0);assert(page.raw.includes("Configure the label URL"));assert(!page.raw.includes('>Print labels<'));}
    return symbols;
  }
  const symbols=await checkLabels(labelsPath,cartonRows);
  assert.deepEqual(await checkLabels(labelsPath,cartonRows),symbols);
  const changedName=`Renamed catalogue ${runId}`;
  await pool.query('UPDATE products SET name=$1 WHERE id=$2',[changedName,a.productId]);
  assert.equal((await ok(owner,`/api/inventory/containers/${carton.id}`)).productName,"Orange juice A");
  const snapshotLabels=await owner.request(labelsPath);assert(snapshotLabels.raw.includes("Orange juice A"));assert(!snapshotLabels.raw.includes(changedName));
  await pool.query('UPDATE products SET name=$1 WHERE id=$2',["Orange juice A",a.productId]);
  // Exercise more than the existing batch API's 100-container page size.
  const large=await register(receipt([batch({receivedContainerCount:101,acceptedContainerCount:101})]));
  const largeRows=(await pool.query('SELECT id,serial FROM inventory_containers WHERE batch_id=$1 ORDER BY serial',[large.batchIds[0]])).rows;
  await checkLabels(`/inventory/batches/${large.batchIds[0]}/labels`,largeRows);
  const heldLabels=await owner.request(`/inventory/batches/${held.batchIds[0]}/labels`);assert.equal(heldLabels.status,200);if(labelConfig.url)assert(heldLabels.raw.includes("Quarantined"));
  const bulkLabels=await owner.request(`/inventory/batches/${bulk.batchIds[0]}/labels`);assert.equal(bulkLabels.status,200);assert(bulkLabels.raw.includes("Bulk stock has no individual containers"));
  const rejectedLabels=await owner.request(`/inventory/batches/${rejected.batchIds[0]}/labels`);assert.equal(rejectedLabels.status,200);assert(rejectedLabels.raw.includes("no retained containers"));
  assert.deepEqual((await pool.query('SELECT id,serial,state,opened_at,after_opening_deadline_at,remaining_quantity::text FROM inventory_containers WHERE batch_id=$1 ORDER BY serial',[cartons.batchIds[0]])).rows,cartonRows);
  // A member of the organisation without the location assignment cannot scan.
  await pool.query('DELETE FROM location_memberships WHERE restaurant_location_id=$1 AND user_id=$2',[a.locationId,accounts[2]]);
  assert.equal((await member.request(`/api/inventory/containers/${carton.id}`)).status,404);notFoundPage(await member.request(scanPath));
  await pool.query('INSERT INTO location_memberships(organisation_id,restaurant_location_id,user_id,role) VALUES($1,$2,$3,\'STAFF\')',[a.organisationId,a.locationId,accounts[2]]);
  // A fresh authenticated phone has no active-location cookie.
  const freshPhone=await owner.request(scanPath,"GET",undefined,undefined,base,true);assert.equal(freshPhone.status,200);assert(freshPhone.raw.includes(carton.serial));
  await pool.query('UPDATE restaurant_locations SET archived_at=now() WHERE id=$1',[a.locationId]);
  assert.equal((await owner.request(`/api/inventory/containers/${carton.id}`)).status,404);notFoundPage(await owner.request(scanPath));
  await pool.query('UPDATE restaurant_locations SET archived_at=NULL WHERE id=$1',[a.locationId]);
  console.log(`PASS container QR labels: ${labelConfig.url ? "20 and 101 decoded QRs, stable reprints" : "unconfigured origin blocks printing"}, snapshot names, dates, no stock mutation, tenant/location isolation, revoked assignments and archived locations`);
  assert.equal((await member.request("/api/active-location","PUT",{locationId:secondLocation.location.id})).status,404);
  // Staff can't manage the team, see stock levels or open the dashboard data.
  assert.equal((await member.request("/api/team","POST",{expectedLocationId:a.locationId,name:"Forged",email:`forged-${runId}@example.com`,password:"forged-password",role:"STAFF"})).status,404);
  assert.equal((await member.request("/api/inventory/overview")).status,404);
  const staffInventory=await member.request("/inventory");assert.equal(staffInventory.status,200);assert(staffInventory.raw.includes("Register a delivery"));assert(!staffInventory.raw.includes("Orange juice A"));
  assert.equal((await owner.request("/api/stock-registrations","POST",receipt(),randomUUID(),"https://untrusted.example")).status,403);
  console.log("PASS cross-tenant access, assigned-location permissions, staff limits and origin checks");
  await register(receipt([batch({cost:null})]));
  const overview=await ok(owner,"/api/inventory/overview");assert.equal(overview.summary.inventoryValue.value.complete,false);assert(overview.summary.inventoryValue.value.unknownCostBatchCount>0);assert(overview.summary.urgentExpiries.value<=overview.summary.expiringSoon.value);assert.equal(overview.summary.stockAtRisk.state,"unavailable");assert.equal(overview.summary.predictedSurplus.state,"unavailable");
  const dashboard=await owner.request("/dashboard");assert.equal(dashboard.status,200);assert(dashboard.raw.includes("Known costs only"));assert(!dashboard.raw.includes("fixture-organisation"));
  console.log("PASS real dashboard aggregates, unknown cost coverage and predictions unavailable");

  const snapshotBefore=(await pool.query('SELECT product_snapshot FROM inventory_batches WHERE id=$1',[first.batchIds[0]])).rows[0].product_snapshot;
  const rule={manufacturerOpeningInstructions:"Use within three days after opening and refrigerate",openingLifeHours:"72",openingRuleVerification:"VERIFIED",afterOpeningStorageType:"CHILLED",afterOpeningStorageInstructions:"Keep refrigerated with the lid closed",openingRuleEvidence:"Integration fixture manufacturer label"};
  const savedRule=await ok(owner,`/api/products/${a.productId}/opening-rule`,"PATCH",rule);
  assert.equal(savedRule.rule.openingLifeHours,"72");assert.equal(savedRule.rule.afterOpeningStorageType,"CHILLED");assert(savedRule.verifiedAt);
  const fetchedRule=await ok(owner,`/api/products/${a.productId}/opening-rule`);assert.deepEqual(fetchedRule.rule,savedRule.rule);
  const verification=(await pool.query('SELECT opening_rule_verified_by,safety_evidence,storage_type FROM products WHERE id=$1',[a.productId])).rows[0];assert.equal(verification.opening_rule_verified_by,accounts[0]);assert.equal(verification.safety_evidence,null);assert.equal(verification.storage_type,"AMBIENT");
  assert.deepEqual((await pool.query('SELECT product_snapshot FROM inventory_batches WHERE id=$1',[first.batchIds[0]])).rows[0].product_snapshot,snapshotBefore);
  assert.equal((await member.request(`/api/products/${a.productId}/opening-rule`,"PATCH",rule)).status,404);
  assert.equal((await outsider.request(`/api/products/${a.productId}/opening-rule`)).status,404);
  assert.equal((await outsider.request(`/api/products/${a.productId}/opening-rule`,"PATCH",rule)).status,404);
  assert.equal((await client().request(`/api/products/${a.productId}/opening-rule`)).status,401);
  assert.equal((await owner.request(`/api/products/${a.productId}/opening-rule`,"PATCH",{...rule,openingRuleVerifiedBy:"forged"})).status,400);
  const missingRule=await owner.request(`/api/products/${a.productId}/opening-rule`,"PATCH",{...rule,afterOpeningStorageType:null});assert.equal(missingRule.status,422);assert(missingRule.data.fields.afterOpeningStorageType);
  await assert.rejects(pool.query('UPDATE products SET opening_rule_evidence=NULL WHERE id=$1',[a.productId]),/product_verified_opening_rule/);
  const rulePage=await owner.request(`/inventory/products/${a.productId}/opening-rule`);assert.equal(rulePage.status,200);assert(rulePage.raw.includes("Save opening rule"));
  const newReceipt=await register();
  const futureBatch=(await pool.query('SELECT product_snapshot,verification_flags FROM inventory_batches WHERE id=$1',[newReceipt.batchIds[0]])).rows[0];assert.equal(futureBatch.product_snapshot.afterOpeningStorageType,"CHILLED");assert.equal(futureBatch.product_snapshot.openingLifeHours,"72");assert(!futureBatch.verification_flags.includes("OPENING_RULE_UNVERIFIED"));
  const containersAfterRule=await pool.query('SELECT state,opened_at,after_opening_deadline_at FROM inventory_containers WHERE batch_id=$1',[newReceipt.batchIds[0]]);assert(containersAfterRule.rows.every(row=>row.state==="SEALED"&&row.opened_at===null&&row.after_opening_deadline_at===null));
  await ok(owner,`/api/products/${a.productId}/opening-rule`,"PATCH",{...rule,openingRuleVerification:"UNVERIFIED"});
  assert.equal((await ok(owner,`/api/products/${a.productId}/opening-rule`)).verifiedAt,null);
  console.log("PASS product opening rules: save/read, separate storage/evidence, server verification identity, permissions, database constraints and immutable batch snapshots");

  const csvProductName=`CSV flour ${runId}`;
  const csv=["product_name,tracking_mode,unit,quantity_per_container,quantity,batch_number,best_before,storage_type,supplier,invoice_reference,purchase_price,price_basis",
    `Orange juice A,PACKAGED,L,1,3,CSV-OJ,${date(5)},AMBIENT,Supplier A,CSV-${runId},1.20,PER_CONTAINER`,
    `${csvProductName},BULK,KG,,5,CSV-FLOUR,${date(20)},AMBIENT,Supplier A,CSV-${runId},2,PER_UNIT`].join("\n");
  const csvBody={action:"preview",expectedLocationId:a.locationId,csv,mapping:detectCsvMapping(readStockCsv(csv).headers),defaults:{supplierId:a.supplierId,expectedDeliveryId:"",receivedAt:new Date().toISOString(),storageLocationId:"",quarantineStorageLocationId:"",packagingCondition:"INTACT",dateFormat:"ISO"}};
  const csvBefore=await snapshot();
  const checkedCsv=await ok(owner,"/api/stock-imports","POST",csvBody);
  assert.equal(checkedCsv.preview.errors.length,0);assert.equal(checkedCsv.preview.items.length,2);assert(checkedCsv.preview.reviewToken);
  assert.equal(checkedCsv.preview.items[0].match,"Existing product");assert.equal(checkedCsv.preview.items[1].match,"New product");
  assert.deepEqual(await snapshot(),csvBefore);
  assert.equal((await pool.query('SELECT count(*)::int n FROM products WHERE organisation_id=$1 AND name=$2',[a.organisationId,csvProductName])).rows[0].n,0);
  const csvCommit={...csvBody,action:"import",reviewToken:checkedCsv.preview.reviewToken,deliveryChecked:true};
  assert.equal((await owner.request("/api/stock-imports","POST",{...csvCommit,deliveryChecked:false})).status,422);
  assert.equal((await owner.request("/api/stock-imports","POST",{...csvCommit,reviewToken:"wrong"})).status,409);
  const invalidCsv=await ok(owner,"/api/stock-imports","POST",{...csvBody,defaults:{...csvBody.defaults,storageLocationId:b.storageId}});assert.equal(invalidCsv.preview.errors.length,2);
  assert.equal((await owner.request("/api/stock-imports","POST",{...csvBody,expectedLocationId:b.locationId})).status,409);
  assert.equal((await member.request("/api/stock-imports","POST",csvBody)).status,200,"staff can check a supplier's CSV delivery");
  assert.equal((await client().request("/api/stock-imports","POST",csvBody)).status,401);
  assert.equal((await owner.request("/api/stock-imports","POST",csvBody,undefined,"https://untrusted.example")).status,403);
  assert.deepEqual(await snapshot(),csvBefore);
  const csvImports=await Promise.all([ok(owner,"/api/stock-imports","POST",csvCommit),ok(owner,"/api/stock-imports","POST",csvCommit)]);
  assert.equal(csvImports[0].result.receiptId,csvImports[1].result.receiptId);assert.equal(csvImports[0].result.batchIds.length,2);assert.equal(csvImports[0].result.containerCount,3);
  const csvAfter=await snapshot();assert.equal(csvAfter.receipts,csvBefore.receipts+1);assert.equal(csvAfter.batches,csvBefore.batches+2);assert.equal(csvAfter.movements,csvBefore.movements+4);
  const csvStorageRows=await pool.query('SELECT storage_location_id,quarantine_storage_location_id FROM inventory_batches WHERE receipt_id=$1',[csvImports[0].result.receiptId]);assert(csvStorageRows.rows.every(row=>row.storage_location_id===null&&row.quarantine_storage_location_id===null));
  const csvContainers=await pool.query('SELECT id,storage_location_id FROM inventory_containers WHERE batch_id=ANY($1::uuid[])',[csvImports[0].result.batchIds]);assert(csvContainers.rows.every(row=>row.storage_location_id===null));
  const unassignedContainer=await ok(owner,`/api/inventory/containers/${csvContainers.rows[0].id}`);assert.equal(unassignedContainer.storage,null);
  const again=await ok(owner,"/api/stock-imports","POST",{...csvBody,csv:'\uFEFF'+csv.replaceAll('\n','\r\n')+'\r\n'});assert(again.result.replayed);assert.equal(again.result.receiptId,csvImports[0].result.receiptId);assert.deepEqual(await snapshot(),csvAfter);
  const csvPage=await owner.request(`/inventory?q=${encodeURIComponent(csvProductName)}`);assert.equal(csvPage.status,200);assert(csvPage.raw.includes(csvProductName));assert(csvPage.raw.includes("5 kg"));
  console.log("PASS CSV import: read-only preview, existing/new products, packaged/bulk stock, atomic persistence, concurrent and repeat-upload deduplication, checked delivery, stale tokens, tenant/storage isolation and permissions");
  const noStorage=await register(receipt([batch({storageLocationId:null,quarantineStorageLocationId:null,acceptedContainerCount:7,quarantinedContainerCount:3,dispositionReason:"Staff will sort this delivery"})]));
  const noStorageContainers=await pool.query('SELECT disposition,storage_location_id FROM inventory_containers WHERE batch_id=$1',[noStorage.batchIds[0]]);assert.equal(noStorageContainers.rows.length,10);assert(noStorageContainers.rows.every(row=>row.storage_location_id===null));assert.equal(noStorageContainers.rows.filter(row=>row.disposition==="QUARANTINED").length,3);
  const noStoragePage=await owner.request(`/inventory?q=${encodeURIComponent(noStorage.batchCodes[0])}`);assert.equal(noStoragePage.status,200);assert(noStoragePage.raw.includes("Not assigned"));
  const noStorageBulk=await register(receipt([batch({product:{id:bulkProduct.product.id},trackingMode:"BULK",unit:"KG",quantityPerContainer:null,receivedContainerCount:null,acceptedContainerCount:null,rejectedContainerCount:null,quarantinedContainerCount:null,receivedQuantity:"5",acceptedQuantity:"3",rejectedQuantity:"0",quarantinedQuantity:"2",storageLocationId:null,quarantineStorageLocationId:null,dispositionReason:"Staff will sort this delivery",cost:{basis:"PER_UNIT",amount:"2",currency:"GBP"}})]));assert.equal(noStorageBulk.containerCount,0);
  const noStorageBulkRow=(await pool.query('SELECT storage_location_id,quarantine_storage_location_id,bulk_available_quantity::text,bulk_quarantined_quantity::text FROM inventory_batches WHERE id=$1',[noStorageBulk.batchIds[0]])).rows[0];assert.equal(noStorageBulkRow.storage_location_id,null);assert.equal(noStorageBulkRow.quarantine_storage_location_id,null);assert.equal(Number(noStorageBulkRow.bulk_available_quantity),3000);assert.equal(Number(noStorageBulkRow.bulk_quarantined_quantity),2000);
  console.log("PASS optional storage: CSV and manual registration, accepted/quarantined packaged and bulk stock, null-safe container details and unassigned inventory display");

}

try {await main();} finally {
  await pool.end();
  for(const id of users){const result:ReturnType<typeof spawnSync>=spawnSync("neon",["neon-auth","user","delete",id,"--project-id","solitary-mountain-13405859","--branch",process.env.WORTH_INVENTORY_TEST_BRANCH!],{encoding:"utf8"});assert.equal(result.status,0,"Development test account cleanup failed");}
  console.log("CLEANUP Removed temporary Auth accounts. Append-only inventory fixtures remain only on the expiring development branch.");
}
