import "server-only";
import { InventoryError, missingInventorySchema } from "./errors";
import { sameRequestOrigin } from "@/lib/request-origin";

export function json(data:unknown,status=200) { return Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}}); }
export async function input(request:Request,maxLength=150000):Promise<unknown> {
  if(!sameRequestOrigin(request)) throw new InventoryError(403,"Invalid request origin.");
  if(!request.headers.get("content-type")?.startsWith("application/json")) throw new InventoryError(400,"Send JSON input.");
  if(Number(request.headers.get("content-length"))>maxLength) throw new InventoryError(413,"This request is too large.");
  const raw=await request.text();
  if(raw.length>maxLength) throw new InventoryError(413,"This request is too large.");
  try{return JSON.parse(raw);}catch{throw new InventoryError(400,"Invalid JSON.");}
}
export async function handle(run:()=>Promise<Response>):Promise<Response> {
  try{return await run();}catch(error){
    if(error instanceof InventoryError) return json({error:error.message,fields:error.fields},error.status);
    if(missingInventorySchema(error)) return json({error:"Inventory database setup has not been activated yet."},503);
    if(typeof error === "object" && error!==null && "code" in error && error.code === "P2002") return json({error:"A matching record already exists. Select the existing record."},409);
    console.error("Inventory operation failed",error);
    return json({error:"Unable to complete this inventory request. Please try again."},500);
  }
}
