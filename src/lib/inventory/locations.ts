import "server-only";
import { getDb } from "@/lib/db";
import { InventoryError } from "./errors";
import { object,text,uuid,choice } from "./validation";
import type { InventoryContext } from "./context";
import { parseAddress } from "@/lib/accounts/input";

export async function createRestaurant(userId:string,input:unknown) {
  const addressKeys=["addressLine1","addressLine2","town","postcode","collectionPhone"] as const;
  const v=object(input,["organisationId","name","country","timeZone","currency",...addressKeys]);
  // Optional here so older clients keep working; complete or absent, never partial.
  const address=addressKeys.some((key)=>v[key]!==undefined && v[key]!==null && v[key]!=="")?parseAddress(Object.fromEntries(addressKeys.map((key)=>[key,v[key]]))):{};
  const organisationId=uuid(v.organisationId,"organisation");
  const membership=await getDb().membership.findUnique({where:{organisationId_userId:{organisationId,userId}}});
  if(!membership || !["OWNER","ADMIN"].includes(membership.role)) throw new InventoryError(403,"Only an organisation owner or admin can create restaurant locations.");
  const name=text(v.name,"restaurant name",100,true)!;
  choice(v.country??"GB",["GB"],"country");choice(v.timeZone??"Europe/London",["Europe/London"],"timezone");choice(v.currency??"GBP",["GBP"],"currency");
  return getDb().restaurantLocation.create({data:{organisationId,name,...address}});
}
export async function storageLocations(context:InventoryContext) {
  return getDb().storageLocation.findMany({where:{organisationId:context.organisationId,restaurantLocationId:context.locationId,archivedAt:null},select:{id:true,name:true,type:true,quarantine:true},orderBy:{name:"asc"}});
}
export async function createStorage(context:InventoryContext,input:unknown) {
  if(!context.canManage) throw new InventoryError(403,"Only an owner or admin can create storage locations.");
  const v=object(input,["name","type","quarantine"]);
  if(v.quarantine!==undefined && typeof v.quarantine!=="boolean") throw new InventoryError(422,"Check quarantine storage.");
  return getDb().storageLocation.create({data:{organisationId:context.organisationId,restaurantLocationId:context.locationId,name:text(v.name,"storage name",100,true)!,type:choice(v.type,["AMBIENT","CHILLED","FROZEN"] as const,"storage type"),quarantine:v.quarantine === true}});
}
