import "server-only";
import { cookies } from "next/headers";
import { verifiedUser } from "@/lib/organisations";
import { getDb } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { InventoryError, missingInventorySchema } from "./errors";
import type { InventoryBootstrap } from "./types";

export const LOCATION_COOKIE = "worth_location";
export async function requireInventoryUser() {
  const user = await verifiedUser();
  if (!user) throw new InventoryError(401,"Sign in to continue.");
  return user;
}

export async function locationContext(userId:string, id:string, tx:Prisma.TransactionClient = getDb()) {
  const location=await tx.restaurantLocation.findFirst({where:{id,archivedAt:null,organisation:{memberships:{some:{userId}}}},include:{organisation:{select:{memberships:{where:{userId},select:{role:true}}}},assignments:{where:{userId},select:{canRegisterStock:true}}}});
  if(!location) throw new InventoryError(404,"Restaurant location not found.");
  const role=location.organisation.memberships[0]?.role;
  const canManage=role === "OWNER" || role === "ADMIN";
  if(!canManage && !location.assignments.length) throw new InventoryError(404,"Restaurant location not found.");
  return {userId,organisationId:location.organisationId,locationId:location.id,timeZone:location.timeZone,currency:location.currency,canManage,canRegisterStock:canManage || Boolean(location.assignments[0]?.canRegisterStock),role};
}
export type InventoryContext = Awaited<ReturnType<typeof locationContext>>;

export async function activeContext(requireWrite=false) {
  const user=await requireInventoryUser();
  const selected=(await cookies()).get(LOCATION_COOKIE)?.value;
  if(!selected || !/^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(selected)) throw new InventoryError(409,"Choose a restaurant location first.");
  const context=await locationContext(user.id,selected);
  if(requireWrite && !context.canRegisterStock) throw new InventoryError(403,"You do not have permission to register stock at this location.");
  return context;
}

export async function getInventoryBootstrap(userId:string):Promise<InventoryBootstrap> {
  const memberships=await getDb().membership.findMany({where:{userId},select:{role:true,organisation:{select:{id:true,name:true}}},orderBy:{createdAt:"asc"}});
  const organisations=memberships.map(({role,organisation})=>({...organisation,role}));
  try {
    const locations=await getDb().restaurantLocation.findMany({where:{archivedAt:null,organisation:{memberships:{some:{userId}}},OR:[{organisation:{memberships:{some:{userId,role:{in:["OWNER","ADMIN"]}}}}},{assignments:{some:{userId}}}]},include:{organisation:{select:{name:true}},assignments:{where:{userId},select:{canRegisterStock:true}}},orderBy:{createdAt:"asc"},take:200});
    const options=locations.map((location)=>{
      const role=memberships.find((m)=>m.organisation.id===location.organisationId)?.role;
      const canManage=role === "OWNER" || role === "ADMIN";
      return {id:location.id,name:location.name,organisationId:location.organisationId,organisationName:location.organisation.name,timeZone:location.timeZone,currency:location.currency,canManage,canRegisterStock:canManage || Boolean(location.assignments[0]?.canRegisterStock)};
    });
    const candidate=(await cookies()).get(LOCATION_COOKIE)?.value;
    return {available:true,locations:options,selectedId:options.some((l)=>l.id===candidate)?candidate!:"",organisations};
  } catch(error) {
    if(missingInventorySchema(error)) return {available:false,locations:[],selectedId:"",organisations};
    throw error;
  }
}
