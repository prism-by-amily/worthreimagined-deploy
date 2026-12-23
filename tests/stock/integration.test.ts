import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { getDb } from "@/lib/db";
import { parseAllergenInput } from "@/lib/allergens/allergens";
import { saveProductAllergens } from "@/lib/allergens/service";
import { locationContext, type InventoryContext } from "@/lib/inventory/context";
import { inventoryOverview } from "@/lib/inventory/queries";
import { expiryAttention, listExpiries } from "@/lib/expiry/list";
import { expirySearch } from "@/lib/expiry/presentation";
import { registerStock } from "@/lib/inventory/register-stock";
import type { BatchInput } from "@/lib/inventory/types";
import { parseRegistration } from "@/lib/inventory/validation";
import { parseCreate, parseMovement, parseReconciliation } from "@/lib/stock/domain";
import { recordMovement } from "@/lib/stock/movements";
import { changeReconciliation, createReconciliation, getReconciliation } from "@/lib/stock/reconciliations";
import { balances, consumptionHistory, countPlan, movementHistory, movementPacks, outlookList, kitchenToday, reconciliationHistory, savePolicy, stockOptions, surplusList } from "@/lib/stock/queries";
import { spare } from "@/lib/stock/surplus-list";
import { saveActionPlan } from "@/lib/expiry/action-plans";
import { parseActionInput } from "@/lib/expiry/actions";
import { createOffer, listOffers } from "@/lib/redistribution/service";
import { offerSearch } from "@/lib/redistribution/offers";

if(process.env.WORTH_STOCK_TEST_BRANCH!=="br-cold-star-bjor2qkc"||!new URL(process.env.DATABASE_URL!).hostname.startsWith("ep-curly-cherry-bje2gs7w"))throw new Error("Run only through the guarded schema-only synthetic stock-engine branch script.");
const db=getDb();
test("stock engine on isolated synthetic restaurant data",async t=>{
 const run=randomUUID(),owner=`synthetic-owner-${run}`,member=`synthetic-staff-${run}`,reader=`synthetic-reader-${run}`;
 const now=Date.now();let tick=now-6*86400000;
 t.mock.timers.enable({apis:["Date"],now:tick});
 const advance=(ms=60000)=>{tick+=ms;t.mock.timers.setTime(tick);};
 const org=await db.organisation.create({data:{name:`Stock engine synthetic ${run}`,slug:`stock-synthetic-${run}`,memberships:{create:{userId:owner,role:"OWNER"}}}});
 const location=await db.restaurantLocation.create({data:{organisationId:org.id,name:"Synthetic test kitchen"}});
 const storage=await db.storageLocation.create({data:{organisationId:org.id,restaurantLocationId:location.id,name:"Dry store",type:"AMBIENT"}});
 const c=await locationContext(owner,location.id);
 const product=await db.product.create({data:{organisationId:org.id,name:"Synthetic flour",normalisedName:"synthetic flour",trackingMode:"BULK",unit:"KG",storageType:"AMBIENT",createdBy:owner}});
 const packaged=await db.product.create({data:{organisationId:org.id,name:"Synthetic tins",normalisedName:"synthetic tins",trackingMode:"PACKAGED",unit:"EACH",quantityPerContainer:10,storageType:"AMBIENT",createdBy:owner}});
 const supplier=await db.supplier.create({data:{organisationId:org.id,name:"Synthetic supplier",normalisedName:"synthetic supplier",createdBy:owner}});
 const batch=(quantity="30",overrides:Partial<BatchInput>={}):BatchInput=>({product:{id:product.id},trackingMode:"BULK",unit:"KG",manufacturerBatchNumber:`LOT-${randomUUID()}`,missingBatchReason:null,allergenCheckId:null,quantityQuality:"VERIFIED",quantityPerContainer:null,receivedContainerCount:null,acceptedContainerCount:null,rejectedContainerCount:null,quarantinedContainerCount:null,receivedQuantity:quantity,acceptedQuantity:quantity,rejectedQuantity:"0",quarantinedQuantity:"0",dateType:"NOT_APPLICABLE",printedExpiryDate:null,missingDateReason:"Synthetic fixture with no printed date",storageLocationId:storage.id,quarantineStorageLocationId:null,packagingCondition:"INTACT",deliveryTemperature:null,dispositionReason:null,qualityReviewNote:null,cost:null,...overrides});
 const receive=(rows:BatchInput[])=>registerStock(c,parseRegistration({expectedLocationId:c.locationId,supplier:{id:supplier.id},receivedAt:new Date().toISOString(),invoiceReference:`SYN-${randomUUID()}`,notes:"Synthetic test stock",batches:rows}),randomUUID());
 const receipt=await receive([batch()]);const batchId=receipt.batchIds[0];
 const movement=async(type:string,quantity:string,id=batchId,overrides:Record<string,unknown>={},context=c)=>{const b=await db.inventoryBatch.findUniqueOrThrow({where:{id}});return parseMovement({expectedLocationId:context.locationId,requestKey:randomUUID(),batchId:id,containerId:null,bucket:"AVAILABLE",type,quantity,unit:b.unit,occurredAt:new Date().toISOString(),referenceId:`SYN-${randomUUID()}`,notes:"Synthetic movement test",expectedRevision:b.stockRevision,...overrides});};
 const create=async(ids=[product.id],context=c)=>createReconciliation(context,parseCreate({expectedLocationId:context.locationId,requestKey:randomUUID(),productIds:ids,notes:"Synthetic physical stock check"}));
 const action=async(id:string,kind:"SAVE"|"SUBMIT"|"APPROVE"|"CANCEL",values?:Record<string,string|null>,context=c,increaseReason?:string)=>{const check=await getReconciliation(context,id);const why=(item:typeof check.items[number],value:string|null)=>increaseReason&&value!==null&&item.expectedQuantity!.lt(value)?{increaseReason}:{};const input=parseReconciliation({expectedLocationId:context.locationId,requestKey:randomUUID(),expectedRevision:check.revision,action:kind,notes:check.notes,items:["SAVE","SUBMIT"].includes(kind)?check.items.map(item=>({id:item.id,actualQuantity:values?values[item.id]??null:item.expectedQuantity!.toFixed(),...why(item,values?.[item.id]??null)})):[]});return {input,result:await changeReconciliation(context,id,input)};};
 const approve=async(ids=[product.id],values?:(check:Awaited<ReturnType<typeof getReconciliation>>)=>Record<string,string|null>,increaseReason?:string)=>{const created=await create(ids);const check=await getReconciliation(c,created.id);await action(created.id,"SUBMIT",values?.(check),c,increaseReason);advance(1000);await action(created.id,"APPROVE");return getReconciliation(c,created.id);};
 try{
  await t.test("receipt registration reuses the original immutable ledger and precise snapshots",async()=>{const rows=await db.stockMovement.findMany({where:{batchId}});assert.equal(rows.length,1);assert.equal(rows[0].transactionType,"PURCHASE_RECEIPT");assert.equal(rows[0].previousStockQuantity?.toFixed(),"0");assert.equal(rows[0].updatedStockQuantity?.toFixed(),"30000");assert.equal(rows[0].referenceId,receipt.receiptId);});
  let baselineId="";
  await t.test("first approved count establishes a baseline without inventing consumption",async()=>{const check=await approve();baselineId=check.id;const obs=await db.consumptionObservation.findFirstOrThrow({where:{reconciliationId:check.id}});assert.equal(obs.dataQuality,"BASELINE");assert.equal(obs.totalConsumptionQuantity,null);assert.equal(obs.durationSeconds,0);});
  advance(86400000);
  await t.test("multiple deliveries, wastage and direct consumption are counted once across batches",async()=>{
   await receive([batch("4"),batch("6")]);
   await recordMovement(c,await movement("WASTAGE","1000"));
   advance();await recordMovement(c,await movement("CONSUMPTION","5000"));advance();
   const check=await approve([product.id],check=>Object.fromEntries(check.items.map(i=>[i.id,i.batchId===batchId&&i.bucket==="AVAILABLE"?"22000":i.expectedQuantity!.toFixed()])));
   const obs=await db.consumptionObservation.findFirstOrThrow({where:{reconciliationId:check.id}});assert.equal(obs.openingReconciliationId,baselineId);assert.equal(obs.closingQuantity.toFixed(),"32000");assert.equal(obs.incomingQuantity.toFixed(),"10000");assert.equal(obs.wastageQuantity.toFixed(),"1000");assert.equal(obs.directlyRecordedQuantity.toFixed(),"5000");assert.equal(obs.totalConsumptionQuantity?.toFixed(),"7000");assert.equal(obs.estimatedConsumptionQuantity?.toFixed(),"2000");
   const lots=await db.inventoryBatch.findMany({where:{organisationId:org.id,productId:product.id}});assert.equal(lots.length,3);assert.equal(lots.find(b=>b.id===batchId)?.bulkAvailableQuantity.toFixed(),"22000");assert.equal(new Set(lots.map(b=>b.manufacturerBatchNumber)).size,3);
   const history=await getReconciliation(c,check.id);assert.equal(history.items.find(i=>i.batchId===batchId&&i.bucket==="AVAILABLE")?.recordedWastage,"1000");
  });
  advance();
  await t.test("idempotent movement retries reject changed input and never deplete stock twice",async()=>{const input=await movement("EXPIRY","1000");const first=await recordMovement(c,input);assert.equal((await recordMovement(c,input)).id,first.id);await assert.rejects(recordMovement(c,{...input,quantity:"2000"}),/different movement/);assert.equal(await db.stockMovement.count({where:{organisationId:org.id,requestKey:input.requestKey}}),1);});
  advance();
  await t.test("donations and both directions of transfer are non-consumption movements",async()=>{for(const [type,q]of[["DONATION","500"],["TRANSFER_OUT","1000"],["TRANSFER_IN","500"],["SALE","500"]]){advance();await recordMovement(c,await movement(type,q));}advance();const check=await approve();const obs=await db.consumptionObservation.findFirstOrThrow({where:{reconciliationId:check.id}});assert.equal(obs.totalConsumptionQuantity?.toFixed(),"0");assert.equal(obs.nonConsumptionQuantity.toFixed(),"3000");assert.equal(obs.incomingQuantity.toFixed(),"500");});
  await t.test("incorrect units and negative stock are rejected atomically",async()=>{const before=await db.inventoryBatch.findUniqueOrThrow({where:{id:batchId}});const count=await db.stockMovement.count({where:{batchId}});await assert.rejects(recordMovement(c,await movement("CONSUMPTION","10",batchId,{unit:"ML"})),/unit/);await assert.rejects(recordMovement(c,await movement("CONSUMPTION","999999999")),/balance/);assert.equal((await db.inventoryBatch.findUniqueOrThrow({where:{id:batchId}})).bulkAvailableQuantity.toFixed(),before.bulkAvailableQuantity.toFixed());assert.equal(await db.stockMovement.count({where:{batchId}}),count);});
  await t.test("check lists name their ingredients and report counting progress",async()=>{
   const draft=await create(),check=await getReconciliation(c,draft.id),find=async(status:string)=>(await reconciliationHistory(c,new URLSearchParams({status}))).items.find(i=>i.id===draft.id);
   const started=await find("DRAFT");assert(started);assert.deepEqual(started.productNames,[check.items[0].batch.product.name]);assert.equal(started.rowCount,check.items.length);assert.equal(started.countedRows,0);
   const saved=await action(draft.id,"SAVE",{[check.items[0].id]:"0"});assert.equal(saved.result.status,"DRAFT");
   assert.equal((await find("DRAFT"))?.countedRows,1);
   await action(draft.id,"CANCEL");assert(await find("CANCELLED"));
  });
  await t.test("missing counts can be saved as drafts but not submitted",async()=>{const draft=await create();const check=await getReconciliation(c,draft.id);const saved=await action(draft.id,"SAVE",Object.fromEntries(check.items.map(i=>[i.id,null])));assert.equal(saved.result.status,"DRAFT");await assert.rejects(action(draft.id,"SUBMIT",{}),/Every batch/);assert.equal((await getReconciliation(c,draft.id)).status,"DRAFT");await action(draft.id,"CANCEL");});
  await t.test("stock changes invalidate stale stock check snapshots",async()=>{const draft=await create();advance();await recordMovement(c,await movement("WASTAGE","100"));await assert.rejects(action(draft.id,"SUBMIT"),/Stock changed/);await action(draft.id,"CANCEL");});
  await t.test("concurrent stock updates permit one winner and no negative inventory",async()=>{advance();const b=await db.inventoryBatch.findUniqueOrThrow({where:{id:batchId}});const inputs=await Promise.all([movement("CONSUMPTION",b.bulkAvailableQuantity.toFixed()),movement("CONSUMPTION",b.bulkAvailableQuantity.toFixed())]);const results=await Promise.allSettled(inputs.map(i=>recordMovement(c,i)));assert.equal(results.filter(r=>r.status==="fulfilled").length,1);assert.equal(results.filter(r=>r.status==="rejected").length,1);assert.equal((await db.inventoryBatch.findUniqueOrThrow({where:{id:batchId}})).bulkAvailableQuantity.toFixed(),"0");});
  await t.test("a delivery is one ledger line per batch and bucket, with its packs behind it",async()=>{
   advance();const boxed=await db.product.create({data:{organisationId:org.id,name:"Synthetic boxes",normalisedName:"synthetic boxes",trackingMode:"PACKAGED",unit:"EACH",quantityPerContainer:10,storageType:"AMBIENT",createdBy:owner}}),lot=`GROUP-${randomUUID()}`;
   const packs=await receive([batch("0",{product:{id:boxed.id},manufacturerBatchNumber:lot,trackingMode:"PACKAGED",unit:"EACH",quantityPerContainer:"10",receivedContainerCount:62,acceptedContainerCount:60,rejectedContainerCount:2,quarantinedContainerCount:0,receivedQuantity:null,acceptedQuantity:null,rejectedQuantity:null,quarantinedQuantity:null,dispositionReason:"Two dented"})]);
   const id=packs.batchIds[0],container=await db.inventoryContainer.findFirstOrThrow({where:{batchId:id}});advance();
   for(const quantity of ["1","2"]){await recordMovement(c,await movement("WASTAGE",quantity,id,{containerId:container.id}));advance();}
   const history=await movementHistory(c,new URLSearchParams({q:lot.toLowerCase()}));
   assert.equal(history.total,4);assert.deepEqual(history.items.map(i=>[i.transactionType,i.toBucket,i.packs,i.quantity.toFixed()]).slice(0,2),[["WASTAGE",history.items[0].toBucket,1,"2"],["WASTAGE",history.items[1].toBucket,1,"1"]]);
   const accepted=history.items.find(i=>i.toBucket==="AVAILABLE")!,rejected=history.items.find(i=>i.toBucket==="REJECTED")!;
   assert.deepEqual([accepted.packs,accepted.packQuantity.toFixed(),accepted.quantity.toFixed(),accepted.previousStockQuantity?.toFixed(),accepted.updatedStockQuantity?.toFixed()],[60,"10","600","0","600"]);
   assert.deepEqual([rejected.packs,rejected.quantity.toFixed(),rejected.previousStockQuantity?.toFixed(),rejected.updatedStockQuantity?.toFixed()],[1,"20","600","600"]);
   const first=await movementPacks(c,accepted.id,new URLSearchParams()),second=await movementPacks(c,accepted.id,new URLSearchParams({page:"2"}));
   assert.equal(first.total,60);assert.equal(first.items.length,50);assert.equal(second.items.length,10);assert.equal(first.items[0].previousStockQuantity?.toFixed(),"0");assert.equal(second.items[9].updatedStockQuantity?.toFixed(),"600");
   assert.equal((await movementHistory(c,new URLSearchParams({q:lot,type:"PURCHASE_RECEIPT",productId:boxed.id,from:new Date(tick-3600000).toISOString(),to:new Date(tick).toISOString()}))).total,2);
   assert.equal((await movementHistory(c,new URLSearchParams({q:"%"}))).total,0,"search text is matched literally");
   await assert.rejects(movementPacks(c,randomUUID(),new URLSearchParams()),/not found/);await assert.rejects(movementPacks(c,history.items[0].id,new URLSearchParams()),/not found/);
  });
  await t.test("separate package and batch identities, capacities and expiries survive reconciliation",async()=>{
   const expiry=new Date(now+10*86400000).toISOString().slice(0,10);const packs=await receive([batch("0",{product:{id:packaged.id},trackingMode:"PACKAGED",unit:"EACH",quantityPerContainer:"10",receivedContainerCount:2,acceptedContainerCount:2,rejectedContainerCount:0,quarantinedContainerCount:0,receivedQuantity:null,acceptedQuantity:null,rejectedQuantity:null,quarantinedQuantity:null,dateType:"BEST_BEFORE",printedExpiryDate:expiry,missingDateReason:null})]);
   await approve([packaged.id]);advance(86400000);const before=await db.inventoryContainer.findMany({where:{batchId:packs.batchIds[0]},orderBy:{id:"asc"}});const check=await approve([packaged.id],check=>Object.fromEntries(check.items.map((i,index)=>[i.id,index===0?"7":"9"])));
   const after=await db.inventoryContainer.findMany({where:{batchId:packs.batchIds[0]},orderBy:{id:"asc"}});assert.deepEqual(after.map(c=>c.id),before.map(c=>c.id));assert.deepEqual(after.map(c=>c.effectiveDeadlineAt?.toISOString()),before.map(c=>c.effectiveDeadlineAt?.toISOString()));assert.equal(after.reduce((s,c)=>s+Number(c.remainingQuantity),0),16);assert.equal((await db.consumptionObservation.findFirstOrThrow({where:{reconciliationId:check.id}})).totalConsumptionQuantity?.toFixed(),"4");
  });
  await t.test("duplicate concurrent approvals create exactly one correction set and one observation",async()=>{const draft=await create([packaged.id]);const check=await getReconciliation(c,draft.id);const values=Object.fromEntries(check.items.map(i=>[i.id,i.expectedQuantity!.minus(1).toFixed()]));await action(draft.id,"SUBMIT",values);const submitted=await getReconciliation(c,draft.id);const input=parseReconciliation({expectedLocationId:c.locationId,requestKey:randomUUID(),expectedRevision:submitted.revision,action:"APPROVE",notes:submitted.notes,items:[]});await Promise.all([changeReconciliation(c,draft.id,input),changeReconciliation(c,draft.id,input)]);assert.equal(await db.consumptionObservation.count({where:{reconciliationId:draft.id}}),1);assert.equal(await db.stockMovement.count({where:{referenceId:draft.id}}),2);await assert.rejects(changeReconciliation(c,draft.id,{...input,notes:"Changed retry"}),/different stock counts/);});
  await t.test("role checks and organisation/location isolation are enforced inside transactions",async()=>{
   await db.membership.createMany({data:[{organisationId:org.id,userId:member,role:"MEMBER"},{organisationId:org.id,userId:reader,role:"MEMBER"}]});await db.locationMembership.createMany({data:[{organisationId:org.id,restaurantLocationId:location.id,userId:member,role:"STAFF"},{organisationId:org.id,restaurantLocationId:location.id,userId:reader,role:"MANAGER"}]});
   const staff=await locationContext(member,location.id),manager=await locationContext(reader,location.id);assert.equal(staff.access,"STAFF");assert.equal(manager.access,"MANAGER");assert.equal(manager.canManage,true);
   const draft=await create([product.id],staff);
   // Staff count blind; the manager sees recorded amounts for the same check.
   assert((await getReconciliation(staff,draft.id)).items.every(i=>i.expectedQuantity===null&&i.recordedWastage===null));
   const recorded=Object.fromEntries((await getReconciliation(manager,draft.id)).items.map(i=>[i.id,i.expectedQuantity!.toFixed()]));
   await action(draft.id,"SUBMIT",recorded,staff);await assert.rejects(action(draft.id,"APPROVE",undefined,staff),/Only a manager/);await action(draft.id,"CANCEL",undefined,manager);
   const outsiderOrg=await db.organisation.create({data:{name:`Stock engine synthetic other ${run}`,slug:`stock-other-${run}`,memberships:{create:{userId:owner,role:"OWNER"}}}});const other=await db.restaurantLocation.create({data:{organisationId:outsiderOrg.id,name:"Other synthetic kitchen"}});const otherContext=await locationContext(owner,other.id);assert.equal((await movementHistory(otherContext,new URLSearchParams())).total,0);assert.equal((await consumptionHistory(otherContext,new URLSearchParams())).total,0);await assert.rejects(getReconciliation(otherContext,baselineId),/not found/);await assert.rejects(recordMovement(otherContext,await movement("WASTAGE","1",batchId,{},otherContext)),/not found/);await assert.rejects(create([product.id],otherContext),/no inventory/);
   const unassigned=await db.restaurantLocation.create({data:{organisationId:org.id,name:"Unassigned synthetic kitchen"}});await assert.rejects(locationContext(member,unassigned.id),/not found/);await assert.rejects(movementHistory({...c,userId:`unknown-${run}`} as InventoryContext,new URLSearchParams()),/not found/);
  });
  await t.test("negative physical-balance results remain visible and excluded from summaries",async()=>{advance();const check=await approve([product.id],check=>Object.fromEntries(check.items.map(i=>[i.id,i.batchId===batchId&&i.bucket==="AVAILABLE"?"50000":i.expectedQuantity!.toFixed()])),"FOUND");const obs=await db.consumptionObservation.findFirstOrThrow({where:{reconciliationId:check.id}});assert.equal(obs.dataQuality,"NEEDS_REVIEW");assert(obs.totalConsumptionQuantity!.lt(0));const history=await consumptionHistory(c,new URLSearchParams({productId:product.id,period:"custom"}));assert(history.aggregation.unallocated.some(o=>o.id===obs.id));});
  await t.test("late backdated movement invalidates affected historical calculations",async()=>{const target=await db.consumptionObservation.findFirstOrThrow({where:{organisationId:org.id,productId:product.id,dataQuality:"ESTIMATED"}});advance();const balanceBefore=await db.inventoryBatch.findUniqueOrThrow({where:{id:batchId}});const late=await recordMovement(c,await movement("WASTAGE","1",batchId,{occurredAt:new Date(target.startAt.getTime()+1000).toISOString()}));assert.equal(late.affectsStock,false);assert.equal((await db.inventoryBatch.findUniqueOrThrow({where:{id:batchId}})).bulkAvailableQuantity.toFixed(),balanceBefore.bulkAvailableQuantity.toFixed());const changed=await db.consumptionObservation.findUniqueOrThrow({where:{id:target.id}});assert.equal(changed.dataQuality,"NEEDS_REVIEW");assert(changed.qualityFlags.includes("LATE_MOVEMENT"));assert.equal(changed.totalConsumptionQuantity?.toFixed(),target.totalConsumptionQuantity?.toFixed());});
  await t.test("historical corrections use compensating entries and cannot be silently rewritten",async()=>{advance();const m=await recordMovement(c,await movement("WASTAGE","100"));const reverse=await recordMovement(c,await movement("ADJUSTMENT_IN","100",batchId,{compensatesMovementId:m.id}));assert.equal(reverse.compensatesMovementId,m.id);await assert.rejects(recordMovement(c,await movement("ADJUSTMENT_IN","100",batchId,{compensatesMovementId:m.id})),/already has/);await assert.rejects(db.stockMovement.update({where:{id:m.id},data:{reason:"Tamper"}}),/append-only/);await assert.rejects(db.stockReconciliation.update({where:{id:baselineId},data:{notes:"Tamper"}}),/immutable/);await assert.rejects(db.stockReconciliationItem.update({where:{id:(await getReconciliation(c,baselineId)).items[0].id},data:{actualQuantity:"100"}}),/immutable/);});
  await t.test("custom, daily and weekly history remains queryable without fabricating daily values",async()=>{const history=await consumptionHistory(c,new URLSearchParams({period:"daily"}));assert(history.total>0);assert(history.aggregation.unallocated.length>0);assert((await consumptionHistory(c,new URLSearchParams({period:"weekly"}))).total===history.total);assert((await balances(c,new URLSearchParams({q:"Synthetic flour"}))).total>0);await savePolicy(c,{expectedLocationId:c.locationId,productId:product.id,frequencyHours:48});assert.equal((await db.ingredientCheckPolicy.findFirstOrThrow({where:{productId:product.id}})).frequencyHours,48);});
  await t.test("history categories filter every page without changing trend totals",async()=>{
   const history=await consumptionHistory(c,new URLSearchParams({period:"custom"}));
   for(const [quality,count] of [["ESTIMATED",history.completeness.estimated],["NEEDS_REVIEW",history.completeness.needsReview],["BASELINE",history.completeness.baseline]] as const){
    const filtered=await consumptionHistory(c,new URLSearchParams({period:"custom",quality}));
    assert.equal(filtered.total,count);
    assert(filtered.items.every(row=>row.dataQuality===quality));
    assert.deepEqual(filtered.completeness,history.completeness);
    assert.deepEqual(filtered.aggregation,history.aggregation);
    const ingredient=await consumptionHistory(c,new URLSearchParams({period:"custom",quality,productId:product.id}));
    assert(ingredient.items.every(row=>row.dataQuality===quality&&row.productId===product.id));
    assert.equal(ingredient.total,await db.consumptionObservation.count({where:{organisationId:org.id,restaurantLocationId:location.id,productId:product.id,dataQuality:quality}}));
    const laterPage=await consumptionHistory(c,new URLSearchParams({quality,page:"2"}));
    assert.equal(laterPage.total,count);
    assert.equal(laterPage.items.length,0);
   }
   const grouped=await consumptionHistory(c,new URLSearchParams({groupBy:"ingredient"}));
   assert.equal(grouped.ingredientTotal,2);
   assert.equal(grouped.ingredients?.length,2);
   assert.equal(new Set(grouped.ingredients?.map(group=>`${group.productId}/${group.unit}`)).size,2);
   assert.equal(grouped.ingredients?.reduce((total,group)=>total+group.items.length,0),history.total);
   for(const group of grouped.ingredients??[]){
    assert(group.items.every(row=>row.productId===group.productId&&row.unit===group.unit));
    assert.equal(group.items.length,await db.consumptionObservation.count({where:{organisationId:org.id,restaurantLocationId:location.id,productId:group.productId,unit:group.unit}}));
    assert(group.items.every((row,index)=>index===0||row.endAt<=group.items[index-1].endAt));
   }
   const nextIngredients=await consumptionHistory(c,new URLSearchParams({groupBy:"ingredient",page:"2"}));
   assert.equal(nextIngredients.ingredientTotal,2);
   assert.equal(nextIngredients.ingredients?.length,0);
   await assert.rejects(consumptionHistory(c,new URLSearchParams({quality:"UNSUPPORTED"})),/valid consumption category/);
  });
  await t.test("each approved count updates consumption and the dated timeline through zero stock",async()=>{
   const rice=await db.product.create({data:{organisationId:org.id,name:"Synthetic rice timeline",normalisedName:"synthetic rice timeline",trackingMode:"BULK",unit:"KG",storageType:"AMBIENT",createdBy:owner}});
   advance();await receive([batch("5",{product:{id:rice.id}})]);
   await approve([rice.id]);advance(73000);
   const reduced=await approve([rice.id],check=>Object.fromEntries(check.items.map(item=>[item.id,item.bucket==="AVAILABLE"?"3000":"0"])));
   const used=await db.consumptionObservation.findFirstOrThrow({where:{reconciliationId:reduced.id}});
   assert.equal(used.totalConsumptionQuantity?.toFixed(),"2000");assert.equal(used.dataQuality,"ESTIMATED");
   advance(73000);
   await approve([rice.id],check=>Object.fromEntries(check.items.map(item=>[item.id,item.bucket==="AVAILABLE"?"2000":"0"])));
   const predicted=await consumptionHistory(c,new URLSearchParams({groupBy:"ingredient",productId:rice.id}));
   assert.equal(predicted.ingredients?.[0].items.length,3);
   const outlook=predicted.ingredients![0].outlook;assert(outlook.state==="ready");
   assert.equal(outlook.early,true);assert.equal(outlook.sampleChecks,3);
   const [forecast]=(await outlookList(c,new URLSearchParams({q:"Synthetic rice timeline"}))).items;
   assert.equal(outlook.recorded,"2000");
   // Counts 73 seconds apart are no daily rate: the list keeps the recorded balance.
   assert.equal(outlook.shortHistory,true);assert.equal(outlook.stock,"2000");assert.deepEqual([forecast.left,forecast.status,forecast.dailyUse],["2000","learning",null]);
   advance(73000);
   const empty=await approve([rice.id],check=>Object.fromEntries(check.items.map(item=>[item.id,"0"])));
   const timeline=await consumptionHistory(c,new URLSearchParams({groupBy:"ingredient",productId:rice.id}));
   const ingredient=timeline.ingredients![0];assert.equal(ingredient.items.length,4);
   assert.deepEqual(ingredient.items.map(item=>item.closingQuantity.toFixed()),["0","2000","3000","5000"]);
   assert.equal(ingredient.items[0].totalConsumptionQuantity?.toFixed(),"2000");
   assert.equal(ingredient.items[0].endAt.toISOString(),empty.submittedAt?.toISOString());
   assert(ingredient.outlook.state==="unavailable");assert.equal(ingredient.outlook.reason,"out_of_stock");
   const listed=(await outlookList(c,new URLSearchParams({q:"Synthetic rice timeline"}))).items;
   assert.equal(listed.length,1);assert.equal(listed[0].status,"out");assert.equal(listed[0].checkedAt,ingredient.items[0].endAt.toISOString());
   const from=new Date(ingredient.items[0].endAt.getTime()-1).toISOString();
   const dated=await consumptionHistory(c,new URLSearchParams({groupBy:"ingredient",productId:rice.id,from}));
   assert.equal(dated.ingredients?.[0].items.length,1);assert.equal(dated.ingredients?.[0].items[0].reconciliationId,empty.id);
   const whole=await consumptionHistory(c,new URLSearchParams({productId:rice.id,from}));assert.equal(whole.total,0);
  });
  await t.test("the outlook stays live after deliveries and recorded use, and finds stock that will expire",async()=>{
   const milk=await db.product.create({data:{organisationId:org.id,name:"Synthetic milk outlook",normalisedName:"synthetic milk outlook",trackingMode:"BULK",unit:"KG",storageType:"AMBIENT",createdBy:owner}});
   const holding=await db.storageLocation.create({data:{organisationId:org.id,restaurantLocationId:location.id,name:"Synthetic hold shelf",type:"AMBIENT",quarantine:true}});
   const hour=3600000,useBy=new Date(Date.now()+4*86400000).toISOString().slice(0,10),only=(available:string)=>(check:Awaited<ReturnType<typeof getReconciliation>>)=>Object.fromEntries(check.items.map(item=>[item.id,item.bucket==="AVAILABLE"?available:"0"]));
   advance();const [dated]=(await receive([batch("200",{product:{id:milk.id},dateType:"USE_BY",printedExpiryDate:useBy,missingDateReason:null})])).batchIds;
   await approve([milk.id]);advance(24*hour);await approve([milk.id],only("176000"));advance(24*hour);await approve([milk.id],only("152000"));
   // One hour later a delivery arrives and some stock leaves; another hour then passes.
   advance(hour);await receive([batch("5",{product:{id:milk.id},acceptedQuantity:"4",quarantinedQuantity:"1",quarantineStorageLocationId:holding.id,dispositionReason:"Synthetic hold"})]);
   await recordMovement(c,await movement("CONSUMPTION","500",dated));await recordMovement(c,await movement("WASTAGE","1000",dated));
   const mistake=await recordMovement(c,await movement("CONSUMPTION","700",dated));
   await recordMovement(c,await movement("ADJUSTMENT_IN","700",dated,{compensatesMovementId:mistake.id,occurredAt:mistake.occurredAt.toISOString()}));
   advance(hour);
   const {outlook,surplus}=(await consumptionHistory(c,new URLSearchParams({groupBy:"ingredient",productId:milk.id}))).ingredients![0];assert(outlook.state==="ready");
   assert.deepEqual(surplus,{state:"learning",days:2});
   const near=(actual:string|undefined,expected:number)=>assert(Math.abs(Number(actual)-expected)<=expected*.0005,`${actual} is not ${expected}`);
   // Count helpers add a second to each day, so the rate is only nearly 1,000 an hour.
   // Ledger: 152,000 - 500 - 1,000 + 4,000. Two hours at 1,000 an hour, 500 of it already recorded.
   assert.equal(outlook.recorded,"154500");near(outlook.stock,153000);near(outlook.dailyUse,24000);assert.equal(outlook.held,"1000");assert.equal(outlook.undated,"0");
   const lot=await db.inventoryBatch.findUniqueOrThrow({where:{id:dated}}),hours=(lot.printedDeadlineAt!.getTime()-Date.now())/hour;
   assert.equal(outlook.losses.length,1);assert.equal(outlook.losses[0].code,lot.internalCode);assert.equal(outlook.losses[0].at,lot.printedDeadlineAt!.toISOString());near(outlook.losses[0].quantity,149000-hours*1000);
   near(String((Date.parse(outlook.runsOutAt!)-lot.printedDeadlineAt!.getTime())/hour),4);
   const listed=await outlookList(c,new URLSearchParams({q:"Synthetic milk outlook",status:"waste"}));
   assert.equal(listed.counts.waste,1);assert.equal(listed.items[0].left,outlook.stock);assert.equal(listed.items[0].waste?.quantity,outlook.losses[0].quantity);assert.equal(listed.items[0].runsOutAt,outlook.runsOutAt);assert.equal(listed.items[0].status,"soon");
   const tins=(await consumptionHistory(c,new URLSearchParams({groupBy:"ingredient",productId:packaged.id}))).ingredients![0].outlook;
   const kept=await db.inventoryContainer.aggregate({where:{organisationId:org.id,restaurantLocationId:location.id,disposition:"ACCEPTED",batch:{productId:packaged.id}},_sum:{remainingQuantity:true}});
   assert.equal(tins.recorded,kept._sum.remainingQuantity?.toFixed());assert(Number(tins.recorded)>0);
   const elsewhere=await outlookList(await locationContext(owner,(await db.restaurantLocation.create({data:{organisationId:org.id,name:"Synthetic empty kitchen"}})).id),new URLSearchParams());assert.equal(elsewhere.total,0);
  });
  await t.test("the outlook lists hundreds of ingredients whose full history is too large to load",async()=>{
   const kitchen=await db.restaurantLocation.create({data:{organisationId:org.id,name:"Synthetic large kitchen"}}),large=await locationContext(owner,kitchen.id);
   const products=Array.from({length:260},(_,n)=>({id:randomUUID(),organisationId:org.id,name:`Large kitchen item ${n}`,normalisedName:`large kitchen item ${n}`,trackingMode:"BULK" as const,unit:"KG" as const,storageType:"AMBIENT" as const,createdBy:owner}));
   await db.product.createMany({data:products});
   const now=Date.now(),day=86400000,days=20,s={organisationId:org.id,restaurantLocationId:kitchen.id};
   const sessions=Array.from({length:days},()=>({...s,id:randomUUID(),requestKey:randomUUID(),payloadHash:"0".repeat(64),createdBy:owner,productIds:[products[0].id]}));
   await db.stockReconciliation.createMany({data:sessions});
   // Item 0 is empty, item 1 lasts two days, and the rest last far longer.
   const closing=(n:number,age:number)=>n===0&&age===0?"0":n===1?String(2000+age*1000):String(90000+age*1000);
   const rows=sessions.flatMap((session,index)=>{const age=days-1-index;return products.map((item,n)=>({...s,productId:item.id,reconciliationId:session.id,startAt:new Date(now-(age+1)*day-60000),endAt:new Date(now-age*day-60000),closingQuantity:closing(n,age),totalConsumptionQuantity:"1000",unit:"G" as const,durationSeconds:86400,dataQuality:"ESTIMATED" as const}));});
   for(let offset=0;offset<rows.length;offset+=1300)await db.consumptionObservation.createMany({data:rows.slice(offset,offset+1300)});
   await assert.rejects(consumptionHistory(large,new URLSearchParams({groupBy:"ingredient"})),/at most 5,000/);
   for(let offset=1;offset<products.length;offset+=20)await registerStock(large,parseRegistration({expectedLocationId:large.locationId,supplier:{id:supplier.id},receivedAt:new Date().toISOString(),invoiceReference:`SYN-${randomUUID()}`,notes:"Synthetic test stock",batches:products.slice(offset,offset+20).map((item,index)=>({...batch(offset+index===1?"2":"90",{product:{id:item.id}}),storageLocationId:null}))}),randomUUID());
   const list=await outlookList(large,new URLSearchParams());
   assert.equal(list.total,260);assert.equal(list.items.length,25);assert.deepEqual(list.items.slice(0,2).map(row=>[row.name,row.status]),[["Large kitchen item 0","out"],["Large kitchen item 1","soon"]]);
   assert.equal(list.counts.ok,258);assert.equal(list.uncounted,0);
   assert.equal((await outlookList(large,new URLSearchParams({q:"item 25",sort:"name"}))).total,11);
   assert.equal((await outlookList(c,new URLSearchParams({q:"Large kitchen"}))).total,0);
   const plan=await countPlan(large);assert(!plan.areas.some(area=>area.items.some(item=>item.name==="Large kitchen item 0")),"empty stock is not counted");
   await assert.rejects(outlookList(large,new URLSearchParams({status:"nope"})),/valid stock outlook filter/);
  });
  await t.test("the surplus list covers the whole kitchen with costs and plans, and stays inside its restaurant",async()=>{
   const kitchen=await db.restaurantLocation.create({data:{organisationId:org.id,name:"Synthetic surplus kitchen"}}),k=await locationContext(owner,kitchen.id),s={organisationId:org.id,restaurantLocationId:kitchen.id};
   const day=86400000,now=Date.now(),useBy=new Date(now+3*day).toISOString().slice(0,10),names=["Surplus chicken","Surplus cartons","Surplus salad","Surplus fish","Surplus rice","Surplus uncounted"];
   const products=names.map(name=>({id:randomUUID(),organisationId:org.id,name,normalisedName:name.toLowerCase(),trackingMode:name==="Surplus cartons"?"PACKAGED" as const:"BULK" as const,unit:"KG" as const,quantityPerContainer:name==="Surplus cartons"?2:null,storageType:"AMBIENT" as const,createdBy:owner}));
   await db.product.createMany({data:products});const [chicken,cartons,salad,fish,rice]=products;
   const row=(item:typeof products[number],quantity:string,overrides:Partial<BatchInput>={})=>({...batch(quantity,{product:{id:item.id},dateType:"USE_BY",printedExpiryDate:useBy,missingDateReason:null,...overrides}),storageLocationId:null});
   await registerStock(k,parseRegistration({expectedLocationId:k.locationId,supplier:{id:supplier.id},receivedAt:new Date().toISOString(),invoiceReference:`SYN-${randomUUID()}`,notes:"Synthetic test stock",batches:[
    row(chicken,"20",{cost:{basis:"TOTAL_BATCH",amount:"124",currency:"GBP"}}),row(cartons,"0",{trackingMode:"PACKAGED",quantityPerContainer:"2",receivedContainerCount:10,acceptedContainerCount:10,rejectedContainerCount:0,quarantinedContainerCount:0,receivedQuantity:null,acceptedQuantity:null,rejectedQuantity:null,quarantinedQuantity:null} as unknown as Partial<BatchInput>),
    row(salad,"20"),row(fish,"20"),row(rice,"20",{dateType:"NOT_APPLICABLE",printedExpiryDate:null,missingDateReason:"Synthetic dry goods have no date"}),row(products[5],"20")]}),randomUUID());
   const sessions=Array.from({length:40},()=>({...s,id:randomUUID(),requestKey:randomUUID(),payloadHash:"0".repeat(64),createdBy:owner,productIds:[chicken.id]}));await db.stockReconciliation.createMany({data:sessions});
   // Daily counts using about 3 kg. Salad has nine days of them, and fish was last counted three days ago.
   const count=(item:typeof products[number],days:number,ago=0)=>sessions.slice(0,days).map((session,age)=>({...s,productId:item.id,reconciliationId:session.id,startAt:new Date(now-(age+1+ago)*day-60000),endAt:new Date(now-(age+ago)*day-60000),closingQuantity:String(20000+age*3000),totalConsumptionQuantity:String([2700,3300,3000,2550,3450][age%5]),unit:"G" as const,durationSeconds:86400,dataQuality:"ESTIMATED" as const}));
   await db.consumptionObservation.createMany({data:[...count(chicken,40),...count(cartons,40),...count(salad,9),...count(fish,30,3),...count(rice,40)]});
   const view=await surplusList(k),find=(name:string)=>view.items.find(item=>item.name===name)!;
   assert.deepEqual(view.items.map(item=>[item.name,item.state]).sort(),[["Surplus cartons","ready"],["Surplus chicken","ready"],["Surplus fish","count_again"],["Surplus salad","learning"]]);
   assert.equal(view.checked,5);assert.equal(view.waiting,1);assert.equal(view.currency,k.currency);
   // Every listed batch must belong to the ingredient it is shown under.
   const owners=new Map((await db.inventoryBatch.findMany({where:s,select:{id:true,productId:true}})).map(entry=>[entry.id,entry.productId]));
   for(const item of view.items){assert.equal(item.batches.length,1);assert.equal(owners.get(item.batches[0].id!),item.productId,item.name);}
   const [lot]=find("Surplus chicken").batches;assert.equal(lot.plan,null);assert.equal(lot.allergens,"UNCHECKED");assert.equal(lot.eligible,"20000");assert.equal(Number(lot.unitCost),.0062);assert.equal(lot.safe?.unproven,null);assert(Number(spare(lot,0))>3000);assert.equal(lot.safe?.levels.length,4);
   // The same amount as the ingredient's own forecast, from the same counts.
   const own=(await consumptionHistory(k,new URLSearchParams({groupBy:"ingredient",productId:chicken.id}))).ingredients![0].surplus;assert(own?.state==="ready");assert(Math.abs(Number(own.batches[0].quantity)-Number(lot.safe!.levels[0].quantity))<=10);
   const today=await kitchenToday(k,new Date()),due=await countPlan(k);assert.deepEqual(today.surplus,{checked:5,batches:4});assert.deepEqual(today.counts,{due:due.due,urgent:due.urgent});
   for(const context of [k,c]){
    const [{summary,horizon},attention,{counts}]=await Promise.all([inventoryOverview(context),expiryAttention(context),listExpiries(context,expirySearch({}))]);
    const {useByToday,useByTomorrow,...gone}=attention;assert.deepEqual(gone,{pastUseBy:counts.expired,pastBestBefore:counts.review,undated:counts.unknown});if(context===k)assert.deepEqual([useByToday,useByTomorrow],[0,0]);
    const ten=horizon.days.slice(0,11).reduce((sum,day)=>sum+day.useBy+day.bestBefore,0);assert.equal(ten,summary.expiringSoon.state==="ready"||summary.expiringSoon.state==="empty"?summary.expiringSoon.value:null);
    const items=horizon.days.flatMap(day=>day.items);for(const item of items){const row=await db.inventoryBatch.findFirstOrThrow({where:{organisationId:context.organisationId,restaurantLocationId:context.locationId,internalCode:item.code},include:{product:true}});assert.equal(row.product.name,item.name);}
    if(context===k)assert(items.length>0);
   }
   const [box]=find("Surplus cartons").batches;assert.equal(box.eligible,"20000");assert.equal(box.unitCost,null);
   const plan=await saveActionPlan(k,lot.id!,parseActionInput({expectedLocationId:k.locationId,expectedRevision:0,requestKey:randomUUID(),kind:"REDISTRIBUTE",status:"PLANNED",quantity:spare(lot,0),dueAt:new Date(Date.parse(lot.at)-day/2).toISOString(),notes:"Synthetic surplus plan"}));
   const after=(await surplusList(k)).items.find(item=>item.name==="Surplus chicken")!.batches[0];assert.deepEqual(after.plan,{kind:"REDISTRIBUTE",status:"PLANNED",quantity:plan.plan.quantity,revision:1});assert.equal(after.safe!.stock.split(".")[0].length,5);
   // Tiles follow the search, and planned food comes before open offers.
   const none={PLANNED:0,AVAILABLE:0,NEEDS_REVIEW:0,EXPIRED:0,CANCELLED:0,DELETED:0},soon=Date.now();
   const listed=await listOffers(k,offerSearch({}));assert.deepEqual(listed.counts,{...none,PLANNED:1});assert.equal(listed.total,1);
   const offer=()=>createOffer(k,{expectedLocationId:k.locationId,planId:plan.plan.id,expectedRevision:1,requestKey:randomUUID(),quantity:"1000",mode:"SALE",audience:"EVERYONE",priceMinor:150,collectionStart:new Date(soon+600000).toISOString(),collectionEnd:new Date(soon+3600000).toISOString(),notes:""});
   await assert.rejects(offer(),/product’s allergens/);
   await saveProductAllergens(k,chicken.id,parseAllergenInput({action:"VERIFY",expectedLocationId:k.locationId,expectedRevision:0,requestKey:randomUUID(),contains:[],mayContain:[],details:null,evidence:"Synthetic label",wholeLabelRead:true,batches:[{id:lot.id,match:"CURRENT"}]}));
   assert.equal((await surplusList(k)).items.find(item=>item.name==="Surplus chicken")!.batches[0].allergens,"CONFIRMED");await offer();
   const both=await listOffers(k,offerSearch({}));assert.deepEqual(both.items.map(item=>item.status),["PLANNED","AVAILABLE"]);assert.equal(both.total,2);
   const sales=await listOffers(k,offerSearch({mode:"SALE",q:"surplus chick"}));assert.deepEqual(sales.counts,{...none,AVAILABLE:1});assert.equal(sales.items.length,1);
   const missed=await listOffers(k,offerSearch({q:"no such food",status:"PLANNED"}));assert.equal(missed.total,0);assert.deepEqual(missed.counts,none);
   assert.deepEqual((await listOffers(c,offerSearch({}))).counts,none);
   assert(!(await surplusList(c)).items.some(item=>names.includes(item.name)),"another restaurant's stock is never listed");
  });
  await t.test("ingredient picker filters the full catalogue across pages and categories, and the count plan follows policies and open checks",async()=>{
   const categoryA=await db.productCategory.create({data:{organisationId:org.id,name:"Picker pantry",normalisedName:"picker pantry"}});
   const categoryB=await db.productCategory.create({data:{organisationId:org.id,name:"Picker second shelf",normalisedName:"picker second shelf"}});
   const entries=Array.from({length:51},(_,index)=>({id:randomUUID(),organisationId:org.id,name:`Picker ingredient ${String(index).padStart(3,"0")}`,normalisedName:`picker ingredient ${String(index).padStart(3,"0")}`,categoryId:index<30?categoryA.id:categoryB.id,trackingMode:"BULK" as const,unit:"KG" as const,storageType:"AMBIENT" as const,createdBy:owner}));
   await db.product.createMany({data:entries});
   for(let offset=0;offset<entries.length;offset+=20)await receive(entries.slice(offset,offset+20).map(entry=>batch("1",{product:{id:entry.id}})));
   const first=await stockOptions(c,new URLSearchParams({q:"Picker ingredient"}));
   const second=await stockOptions(c,new URLSearchParams({q:"Picker ingredient",page:"2"}));
   assert.equal(first.total,51);assert.equal(first.products.length,50);assert.equal(second.total,51);assert.equal(second.products.length,1);
   assert.equal(new Set([...first.products,...second.products].map(entry=>entry.id)).size,51);
   const category=await stockOptions(c,new URLSearchParams({q:"Picker ingredient",categoryId:categoryB.id}));
   assert.equal(category.total,21);assert(category.products.every(entry=>entry.categoryId===categoryB.id));
   assert.equal((await stockOptions(c,new URLSearchParams({q:"ingredient 050",categoryId:categoryB.id}))).total,1);
   const policy=(frequencyHours:number|null)=>savePolicy(c,{expectedLocationId:c.locationId,productId:entries[1].id,frequencyHours});
   const planned=async()=>{const plan=await countPlan(c),area=plan.areas.find(row=>row.items.some(item=>item.productId===entries[1].id));return {plan,area,item:area?.items.find(item=>item.productId===entries[1].id)};};
   // Undated-by-choice food is long life, so a new kitchen's first counts are spread over six days.
   const unset=(await countPlan(c)).areas.flatMap(area=>area.items).filter(item=>item.name.startsWith("Picker ingredient")).length;assert(unset<51,`${unset} due at once`);
   await assert.rejects(policy(0),/frequency/);await policy(24);
   const first1=await planned();assert.equal(first1.area?.name,"Dry store");assert.deepEqual([first1.item?.reason,first1.item?.batches,first1.item?.rows],["new",1,2]);
   advance();const draft=await create([entries[1].id]);const busy=await planned();assert.equal(busy.item,undefined);assert(busy.plan.inProgress>=1);
   await action(draft.id,"CANCEL");assert((await planned()).item);
   advance();await approve([entries[1].id]);assert.equal((await planned()).item,undefined);
   advance(86400000);assert.equal((await planned()).item?.reason,"routine");
   await policy(null);assert.equal((await planned()).item,undefined);
   assert.equal((await stockOptions(c,new URLSearchParams({q:"Picker ingredient 001"}))).products[0].frequencyHours,null);
   const emptyLocation=await db.restaurantLocation.create({data:{organisationId:org.id,name:"Picker empty kitchen"}});
   const emptyContext=await locationContext(owner,emptyLocation.id);
   const empty=await stockOptions(emptyContext,new URLSearchParams({q:"Picker ingredient",categoryId:categoryA.id}));
   assert.equal(empty.total,0);assert.deepEqual(empty.summary,{all:0});
   const none=await countPlan(emptyContext);assert.deepEqual([none.due,none.tomorrow,none.areas],[0,0,[]]);
   await assert.rejects(stockOptions(c,new URLSearchParams({categoryId:"invalid"})),/category/);
  });
  await t.test("an opened carton cannot refill without a reason, and one check at a time may count it",async()=>{
   const oat=await db.product.create({data:{organisationId:org.id,name:"Synthetic oat milk",normalisedName:"synthetic oat milk",trackingMode:"PACKAGED",unit:"L",quantityPerContainer:1,storageType:"AMBIENT",createdBy:owner}});
   advance();await receive([batch("0",{product:{id:oat.id},trackingMode:"PACKAGED",unit:"L",quantityPerContainer:"1",receivedContainerCount:1,acceptedContainerCount:1,rejectedContainerCount:0,quarantinedContainerCount:0,receivedQuantity:null,acceptedQuantity:null,rejectedQuantity:null,quarantinedQuantity:null})]);
   const all=(value:string)=>(check:Awaited<ReturnType<typeof getReconciliation>>)=>Object.fromEntries(check.items.map(item=>[item.id,value]));
   const left=async()=>(await db.inventoryContainer.findFirstOrThrow({where:{batch:{productId:oat.id}}})).remainingQuantity.toFixed();
   advance();const first=await create([oat.id]);await assert.rejects(create([oat.id]),/already being counted/);
   await action(first.id,"SUBMIT",all("750")(await getReconciliation(c,first.id)));await assert.rejects(create([oat.id]),/waiting for approval/);
   advance();await action(first.id,"APPROVE");assert.equal(await left(),"750");
   advance(86400000);const second=await create([oat.id]),check=await getReconciliation(c,second.id);assert.equal(check.items[0].expectedQuantity!.toFixed(),"750");
   await assert.rejects(action(second.id,"SUBMIT",all("1000")(check)),/more than recorded/);assert.equal((await getReconciliation(c,second.id)).status,"DRAFT");
   await action(second.id,"SAVE",all("1000")(check),c,"RECORD_WRONG");assert.equal((await getReconciliation(c,second.id)).items[0].increaseReason,"RECORD_WRONG");
   await assert.rejects(action(second.id,"SUBMIT",all("1000")(check)),/more than recorded/);
   await action(second.id,"SUBMIT",all("1000")(check),c,"RECORD_WRONG");advance();await action(second.id,"APPROVE");
   assert.equal(await left(),"1000");assert.equal((await getReconciliation(c,second.id)).items[0].increaseReason,"RECORD_WRONG");
   assert.match((await db.stockMovement.findFirstOrThrow({where:{referenceId:second.id}})).reason??"",/recorded amount was wrong/);
   assert.equal((await db.consumptionObservation.findFirstOrThrow({where:{reconciliationId:second.id}})).dataQuality,"NEEDS_REVIEW");
  });
  console.log(`Synthetic fixtures retained on expiring schema-only branch: organisation ${org.id}`);
 }finally{t.mock.timers.reset();await db.$disconnect();}
});
