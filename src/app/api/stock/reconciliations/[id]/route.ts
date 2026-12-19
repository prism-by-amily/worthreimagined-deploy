import { activeContext } from "@/lib/inventory/context";
import { handle, input, json } from "@/lib/inventory/http";
import { uuid } from "@/lib/inventory/validation";
import { parseReconciliation } from "@/lib/stock/domain";
import { changeReconciliation, getReconciliation } from "@/lib/stock/reconciliations";
import { revalidateStock } from "@/lib/stock/revalidate";
type Context={params:Promise<{id:string}>};
export async function GET(_request:Request,{params}:Context){return handle(async()=>json(await getReconciliation(await activeContext(),uuid((await params).id,"stock check"))));}
export async function POST(request:Request,{params}:Context){return handle(async()=>{const result=await changeReconciliation(await activeContext(),uuid((await params).id,"stock check"),parseReconciliation(await input(request,150000)));revalidateStock();return json(result);});}
