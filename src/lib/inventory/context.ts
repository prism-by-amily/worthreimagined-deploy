import "server-only";
import { cookies } from "next/headers";
import { verifiedUser } from "@/lib/organisations";
import { getDb } from "@/lib/db";
import { canUse, locationAccess, type Area } from "@/lib/accounts/permissions";
import type { Prisma } from "@/generated/prisma/client";
import { InventoryError, missingInventorySchema } from "./errors";
import type { InventoryBootstrap } from "./types";

export const LOCATION_COOKIE = "worth_location";
const UUID = /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
export async function requireInventoryUser() {
  const user = await verifiedUser();
  if (!user) throw new InventoryError(401,"Sign in to continue.");
  return user;
}

/** Restaurants this user can open: every one for owners and admins, assigned ones for members. */
const accessibleLocations = (userId: string): Prisma.RestaurantLocationWhereInput => ({
  archivedAt: null,
  organisation: { memberships: { some: { userId } } },
  OR: [{ organisation: { memberships: { some: { userId, role: { in: ["OWNER", "ADMIN"] } } } } }, { assignments: { some: { userId } } }],
});

export async function locationContext(userId:string, id:string, tx:Prisma.TransactionClient = getDb()) {
  const location=await tx.restaurantLocation.findFirst({where:{id,archivedAt:null,organisation:{memberships:{some:{userId}}}},include:{organisation:{select:{memberships:{where:{userId},select:{role:true}}}},assignments:{where:{userId},select:{role:true}}}});
  if(!location) throw new InventoryError(404,"Restaurant location not found.");
  const role=location.organisation.memberships[0]?.role;
  const access=locationAccess(role, location.assignments[0]?.role);
  if(!access) throw new InventoryError(404,"Restaurant location not found.");
  // Managers and staff both register stock; only managers manage, approve and see the books.
  return {userId,organisationId:location.organisationId,locationId:location.id,timeZone:location.timeZone,currency:location.currency,access,canManage:access === "MANAGER",canRegisterStock:true,role};
}
export type InventoryContext = Awaited<ReturnType<typeof locationContext>>;

/** Inaccessible areas look like missing records, the same as other locations' data. */
export function requireArea(context: Pick<InventoryContext, "access">, area: Area) {
  if (!canUse(context.access, area)) throw new InventoryError(404, "This isn’t available for your role.", { access: "role" });
}
export const blockedByRole = (error: unknown) => error instanceof InventoryError && error.status === 404 && error.fields.access === "role";

/**
 * The selected restaurant, checked for the part of the app being used. Every
 * caller names its area, so nothing is open to staff by accident.
 */
export async function activeContext(area: Area, requireWrite=false) {
  const user=await requireInventoryUser();
  // Someone still on a manager's temporary password works only after replacing it.
  const profile=await getDb().accountProfile.findUnique({where:{userId:user.id},select:{passwordChangeRequired:true}});
  if(profile?.passwordChangeRequired) throw new InventoryError(403,"Choose your own password before continuing.",{password:"CHANGE_REQUIRED"});
  const context=await chosenLocation(user.id);
  requireArea(context, area);
  if(requireWrite && !context.canRegisterStock) throw new InventoryError(403,"You do not have permission to register stock at this location.");
  return context;
}

/**
 * The saved restaurant, if this user can open it. The cookie outlives sign-out,
 * so it may belong to another account: then it counts as not chosen, which is
 * also what the page header shows (`getInventoryBootstrap`).
 */
async function chosenLocation(userId: string) {
  const saved = (await cookies()).get(LOCATION_COOKIE)?.value;
  if (saved && UUID.test(saved)) {
    try { return await locationContext(userId, saved); }
    catch (error) { if (!(error instanceof InventoryError && error.status === 404)) throw error; }
  }
  const id = await onlyLocation(userId);
  if (!id) throw new InventoryError(409, "Choose a restaurant location first.");
  return locationContext(userId, id);
}

/** Someone with a single restaurant never has to choose it, e.g. new staff. */
async function onlyLocation(userId: string) {
  const locations = await getDb().restaurantLocation.findMany({ where: accessibleLocations(userId), select: { id: true }, take: 2 });
  return locations.length === 1 ? locations[0].id : null;
}

export async function getInventoryBootstrap(userId:string):Promise<InventoryBootstrap> {
  const memberships=await getDb().membership.findMany({where:{userId},select:{role:true,organisation:{select:{id:true,name:true}}},orderBy:{createdAt:"asc"}});
  const organisations=memberships.map(({role,organisation})=>({...organisation,role}));
  try {
    const locations=await getDb().restaurantLocation.findMany({where:accessibleLocations(userId),include:{organisation:{select:{name:true}},assignments:{where:{userId},select:{role:true}}},orderBy:{createdAt:"asc"},take:200});
    const options=locations.flatMap((location)=>{
      const role=memberships.find((m)=>m.organisation.id===location.organisationId)?.role;
      const access=locationAccess(role, location.assignments[0]?.role);
      return access ? [{id:location.id,name:location.name,organisationId:location.organisationId,organisationName:location.organisation.name,timeZone:location.timeZone,currency:location.currency,access,canManage:access === "MANAGER",canRegisterStock:true}] : [];
    });
    const candidate=(await cookies()).get(LOCATION_COOKIE)?.value;
    const selectedId=options.some((l)=>l.id===candidate) ? candidate! : options.length === 1 ? options[0].id : "";
    return {available:true,locations:options,selectedId,organisations};
  } catch(error) {
    if(missingInventorySchema(error)) return {available:false,locations:[],selectedId:"",organisations};
    throw error;
  }
}
