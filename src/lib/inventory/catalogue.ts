import "server-only";
import { getDb } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import type { InventoryContext } from "./context";
import type { ProductDraft, SupplierDraft } from "./types";
import { InventoryError } from "./errors";
import { normaliseName, unitInfo } from "./quantities";
import { allergenLabel } from "@/lib/allergens/allergens";
import { currentChecks, type AllergenCheck } from "@/lib/allergens/batches";
import { archivedMatch, archivedMessage } from "@/lib/suppliers/suppliers";
import type { DeliveryAllergens } from "./types";

function deliveryAllergens(check:AllergenCheck|undefined):DeliveryAllergens|null {
  if(!check) return null;
  return check.status === "ON_HOLD" ? {status:check.status,reason:check.evidence} : {status:check.status,checkId:check.id,label:allergenLabel(check)};
}

export async function createProduct(tx:Prisma.TransactionClient,context:InventoryContext,draft:ProductDraft) {
  if(!context.canManage && (draft.openingRuleVerification === "VERIFIED" || draft.minimumDeliveryTemperature!==null || draft.maximumDeliveryTemperature!==null)) throw new InventoryError(403,"A manager must verify safety information and delivery limits.");
  let categoryId=draft.categoryId;
  if(categoryId && !(await tx.productCategory.findFirst({where:{id:categoryId,organisationId:context.organisationId,archivedAt:null}}))) throw new InventoryError(404,"Category not found.");
  if(draft.categoryName){ const normalisedName=normaliseName(draft.categoryName); const category=await tx.productCategory.upsert({where:{organisationId_normalisedName:{organisationId:context.organisationId,normalisedName}},create:{organisationId:context.organisationId,name:draft.categoryName,normalisedName},update:{}}); if(category.archivedAt) throw new InventoryError(422,"That category has been archived."); categoryId=category.id; }
  const {categoryName,...fields}=draft;
  void categoryName;
  const safetyVerified=context.canManage && Boolean(draft.safetyEvidence);
  return tx.product.create({data:{...fields,categoryId,allergens:draft.allergens ?? Prisma.DbNull,organisationId:context.organisationId,normalisedName:normaliseName(draft.name),createdBy:context.userId,openingRuleVerifiedAt:draft.openingRuleVerification === "VERIFIED" ? new Date() : null,openingRuleVerifiedBy:draft.openingRuleVerification === "VERIFIED" ? context.userId : null,safetyVerifiedAt:safetyVerified?new Date():null,safetyVerifiedBy:safetyVerified?context.userId:null}});
}
export async function createSupplier(tx:Prisma.TransactionClient,context:InventoryContext,draft:SupplierDraft) {
  const normalisedName=normaliseName(draft.name);
  // Adding an archived supplier again would split its history without anyone noticing.
  const archived=archivedMatch(draft,await tx.supplier.findMany({where:{organisationId:context.organisationId,normalisedName},select:{name:true,normalisedName:true,accountReference:true,archivedAt:true}}));
  if(archived) throw new InventoryError(409,archivedMessage(archived.name));
  return tx.supplier.create({data:{...draft,organisationId:context.organisationId,normalisedName,createdBy:context.userId}});
}

function searchParameters(request:Request) {
  const url=new URL(request.url); const q=(url.searchParams.get("q")??"").trim().slice(0,150); const cursor=url.searchParams.get("cursor");
  return {q,cursor:cursor && /^[\da-f-]{36}$/i.test(cursor)?cursor:undefined};
}
export async function searchProducts(context:InventoryContext,request:Request) {
  const {q,cursor}=searchParameters(request);
  const products=await getDb().product.findMany({where:{organisationId:context.organisationId,archivedAt:null,...(cursor?{id:{gt:cursor}}:{}),...(q?{OR:[{name:{contains:q,mode:"insensitive"}},{brand:{contains:q,mode:"insensitive"}},{barcode:{startsWith:q}}]}:{})},orderBy:{id:"asc"},take:31});
  const page=products.slice(0,30); const checks=await currentChecks(getDb(),context.organisationId,page.map((product)=>product.id));
  return {items:page.map((product)=>({...productDto(product),allergenCheck:deliveryAllergens(checks.get(product.id))})),nextCursor:products.length>30?products[29].id:null};
}
export function productDto(product:Awaited<ReturnType<typeof createProduct>>) {
  return {id:product.id,name:product.name,brand:product.brand,categoryId:product.categoryId,categoryName:null,barcode:product.barcode,packagingType:product.packagingType,trackingMode:product.trackingMode,quantityPerContainer:product.quantityPerContainer?.toFixed()??null,unit:product.unit,storageType:product.storageType,storageInstructions:product.storageInstructions,temperatureCheckRequired:product.temperatureCheckRequired,minimumDeliveryTemperature:product.minimumDeliveryTemperature?.toFixed()??null,maximumDeliveryTemperature:product.maximumDeliveryTemperature?.toFixed()??null,manufacturerOpeningInstructions:product.manufacturerOpeningInstructions,openingLifeHours:product.openingLifeHours?.toFixed()??null,openingRuleVerification:product.openingRuleVerification,afterOpeningStorageType:product.afterOpeningStorageType,afterOpeningStorageInstructions:product.afterOpeningStorageInstructions,openingRuleEvidence:product.openingRuleEvidence,safetyEvidence:product.safetyEvidence,allergens:Array.isArray(product.allergens)?product.allergens as string[]:null,allergenVerification:product.allergenVerification,minimumStockLevel:product.minimumStockLevel?.toFixed()??null};
}
export async function searchSuppliers(context:InventoryContext,request:Request) {
  const {q,cursor}=searchParameters(request);
  const items=await getDb().supplier.findMany({where:{organisationId:context.organisationId,archivedAt:null,...(cursor?{id:{gt:cursor}}:{}),...(q?{name:{contains:q,mode:"insensitive"}}:{})},orderBy:{id:"asc"},take:31,select:{id:true,name:true,accountReference:true,email:true,phone:true}});
  return {items:items.slice(0,30),nextCursor:items.length>30?items[29].id:null};
}
/** Every supplier in use, for a list to choose from. Names can repeat, so the account number goes with them. */
export async function supplierOptions(context:InventoryContext) {
  return {items:await getDb().supplier.findMany({where:{organisationId:context.organisationId,archivedAt:null},orderBy:[{normalisedName:"asc"},{id:"asc"}],select:{id:true,name:true,accountReference:true}})};
}
export function sameUnitDimension(a:Parameters<typeof unitInfo>[0],b:Parameters<typeof unitInfo>[0]) { return unitInfo(a).base === unitInfo(b).base; }
