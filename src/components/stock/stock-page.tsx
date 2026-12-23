import { connection } from "next/server";
import { redirect } from "next/navigation";
import { activeContext, blockedByRole } from "@/lib/inventory/context";
import { homeForAccess } from "@/lib/accounts/permissions";
import { InventoryError, missingInventorySchema } from "@/lib/inventory/errors";
import { stockOptions } from "@/lib/stock/queries";
import type { Options } from "@/lib/stock/views";
import { MovementWorkspace } from "./movement-workspace";
import { ReconciliationWorkspace } from "./reconciliation-workspace";
import { ConsumptionWorkspace } from "./consumption-workspace";
import { SurplusWorkspace } from "./surplus-workspace";
export async function StockPage({view}:{view:"movements"|"reconciliation"|"consumption"|"surplus"}) {
 await connection();
 let options:Options;
 const area=view==="movements"?"waste":view==="reconciliation"?"counts":view==="surplus"?"surplus":"analytics";
 try { options=JSON.parse(JSON.stringify(await stockOptions(await activeContext(area),new URLSearchParams()))) as Options; }
 catch(error){
  if(blockedByRole(error))redirect(homeForAccess("STAFF"));
  if(error instanceof InventoryError&&error.status===401)redirect("/auth/sign-in");
  if(error instanceof InventoryError&&error.status===403&&error.fields.email==="EMAIL_NOT_VERIFIED")redirect("/auth/verify-email");
  if(missingInventorySchema(error)||error instanceof InventoryError&&[404,409].includes(error.status))return <><div className="app-page-heading"><h1>Stock & consumption</h1></div><section className="app-error-panel"><h2>{missingInventorySchema(error)?"Stock tracking needs activation":"Choose a restaurant"}</h2><p>{missingInventorySchema(error)?"The stock reconciliation database migration has not been activated for this environment.":"Select a restaurant in the header to view stock movements, physical stock checks and consumption history."}</p></section></>;
  throw error;
 }
 return view==="movements"?<MovementWorkspace key={options.locationId} options={options}/>:view==="reconciliation"?<ReconciliationWorkspace key={options.locationId} options={options}/>:view==="surplus"?<SurplusWorkspace key={options.locationId} options={options}/>:<ConsumptionWorkspace key={options.locationId} options={options}/>;
}
