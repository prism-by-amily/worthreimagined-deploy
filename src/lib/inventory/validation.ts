import { Temporal } from "@js-temporal/polyfill";
import { InventoryError } from "./errors";
import { batchQuantities, Decimal } from "./quantities";
import type { BatchInput, OpeningRuleInput, ProductDraft, ReferenceOrDraft, RegistrationInput, SupplierDraft } from "./types";

export type InputObject = Record<string, unknown>;
export function object(input: unknown, keys: readonly string[]): InputObject {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new InventoryError(400, "Expected an object.");
  const value = input as InputObject;
  if (Object.keys(value).some((key) => !keys.includes(key))) throw new InventoryError(400, "Unexpected input fields.");
  return value;
}
export function text(input: unknown, name: string, max = 150, required = false): string | null {
  if ((input === undefined || input === null || input === "") && !required) return null;
  if (typeof input !== "string" || !input.trim() || input.trim().length > max) throw new InventoryError(422, `Check ${name}.`, { [name]: `Enter ${name}${required ? "" : " or leave it blank"} (maximum ${max} characters).` });
  return input.trim();
}
export function uuid(input: unknown, name = "identifier") { const value = text(input, name, 36, true)!; if (!/^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(value)) throw new InventoryError(422, `Invalid ${name}.`); return value; }
export function choice<T extends string>(input: unknown, values: readonly T[], name: string): T { if (!values.includes(input as T)) throw new InventoryError(422, `Choose ${name}.`); return input as T; }
export function decimal(input: unknown, name: string, required = false, positive = false, places = 6): string | null {
  const value = text(input, name, 30, required);
  if (value === null) return null;
  if (!/^\d+(?:\.\d+)?$/.test(value)) throw new InventoryError(422, `${name} must be a non-negative decimal.`, { [name]: "Enter a decimal amount without a sign or exponent." });
  const parsed = new Decimal(value);
  if (!parsed.isFinite() || parsed.decimalPlaces() > places || parsed.gte("100000000000000") || (positive && !parsed.gt(0))) throw new InventoryError(422, `Check ${name}.`);
  return parsed.toFixed();
}
function count(input: unknown, name: string, required: boolean): number | null { if (!required) { if (input !== null && input !== undefined) throw new InventoryError(422, `${name} does not apply to bulk stock.`); return null; } if (typeof input !== "number" || !Number.isSafeInteger(input) || input < 0 || input > 2000) throw new InventoryError(422, `${name} must be a whole number from 0 to 2000.`); return input; }
function signedTemperature(input: unknown, name: string): string | null { const value = text(input, name, 10); if (!value) return null; if (!/^-?\d+(?:\.\d{1,2})?$/.test(value) || new Decimal(value).lt("-273.15") || new Decimal(value).gt("1000")) throw new InventoryError(422, `Check ${name}.`); return new Decimal(value).toFixed(); }
function boolean(input: unknown, name: string): boolean { if (input === undefined) return false; if (typeof input !== "boolean") throw new InventoryError(422, `Check ${name}.`); return input; }

export function parseOpeningRule(input: unknown): OpeningRuleInput {
  const v = object(input, ["manufacturerOpeningInstructions", "openingLifeHours", "openingRuleVerification", "afterOpeningStorageType", "afterOpeningStorageInstructions", "openingRuleEvidence"]);
  const rule: OpeningRuleInput = {
    manufacturerOpeningInstructions: text(v.manufacturerOpeningInstructions, "opening instructions", 2000),
    openingLifeHours: decimal(v.openingLifeHours, "after-opening hours", false, true, 3),
    openingRuleVerification: choice(v.openingRuleVerification ?? "UNKNOWN", ["UNKNOWN", "UNVERIFIED", "VERIFIED"] as const, "opening-rule verification"),
    afterOpeningStorageType: v.afterOpeningStorageType == null || v.afterOpeningStorageType === "" ? null : choice(v.afterOpeningStorageType, ["AMBIENT", "CHILLED", "FROZEN"] as const, "storage after opening"),
    afterOpeningStorageInstructions: text(v.afterOpeningStorageInstructions, "storage instructions after opening", 2000),
    openingRuleEvidence: text(v.openingRuleEvidence, "opening-rule evidence", 1000),
  };
  if (rule.openingLifeHours && new Decimal(rule.openingLifeHours).gte("1000000000")) throw new InventoryError(422, "After-opening duration exceeds the supported range.");
  if (rule.openingRuleVerification === "VERIFIED") {
    const fields: Record<string, string> = {};
    if (!rule.manufacturerOpeningInstructions) fields.manufacturerOpeningInstructions = "Enter the manufacturer's opening instructions.";
    if (!rule.openingLifeHours) fields.openingLifeHours = "Enter the exact duration after opening.";
    if (!rule.afterOpeningStorageType) fields.afterOpeningStorageType = "Choose storage after opening.";
    if (!rule.openingRuleEvidence) fields.openingRuleEvidence = "Record the label or manufacturer evidence.";
    if (Object.keys(fields).length) throw new InventoryError(422, "Verified opening rules require instructions, duration, storage and evidence.", fields);
  }
  return rule;
}

export function parseProduct(input: unknown): ProductDraft {
  const v = object(input, ["name","brand","categoryId","categoryName","barcode","packagingType","trackingMode","quantityPerContainer","unit","storageType","storageInstructions","temperatureCheckRequired","minimumDeliveryTemperature","maximumDeliveryTemperature","manufacturerOpeningInstructions","openingLifeHours","openingRuleVerification","afterOpeningStorageType","afterOpeningStorageInstructions","openingRuleEvidence","safetyEvidence","allergens","allergenVerification","minimumStockLevel"]);
  const trackingMode = choice(v.trackingMode, ["PACKAGED","BULK"] as const, "tracking mode");
  const opening = parseOpeningRule(Object.fromEntries(["manufacturerOpeningInstructions", "openingLifeHours", "openingRuleVerification", "afterOpeningStorageType", "afterOpeningStorageInstructions", "openingRuleEvidence"].map((key) => [key, v[key]])));
  // Only a check on the product's allergen page verifies them, against the 14 allergens and named batches.
  if (v.allergenVerification === "VERIFIED") throw new InventoryError(422, "Save the product first, then check its label on the Allergens page.");
  const allergenVerification = choice(v.allergenVerification ?? "UNKNOWN", ["UNKNOWN","UNVERIFIED"] as const, "allergen verification");
  const allergens = v.allergens === null || v.allergens === undefined ? null : Array.isArray(v.allergens) && v.allergens.length <= 30 ? v.allergens.map((a) => text(a, "allergen", 80, true)!) : (() => { throw new InventoryError(422, "Check allergen information."); })();
  const p: ProductDraft = { name: text(v.name,"product name",150,true)!, brand: text(v.brand,"brand",100), categoryId: v.categoryId ? uuid(v.categoryId,"category") : null, categoryName: text(v.categoryName,"category name",100), barcode: text(v.barcode,"barcode",64), packagingType: text(v.packagingType,"packaging type",80), trackingMode, quantityPerContainer: decimal(v.quantityPerContainer,"quantity per container",trackingMode === "PACKAGED",true), unit: choice(v.unit,["G","KG","ML","L","EACH"] as const,"measurement unit"), storageType: choice(v.storageType,["AMBIENT","CHILLED","FROZEN"] as const,"storage type"), storageInstructions: text(v.storageInstructions,"storage instructions",2000), temperatureCheckRequired: boolean(v.temperatureCheckRequired,"temperature check"), minimumDeliveryTemperature: signedTemperature(v.minimumDeliveryTemperature,"minimum temperature"), maximumDeliveryTemperature: signedTemperature(v.maximumDeliveryTemperature,"maximum temperature"), ...opening, safetyEvidence: text(v.safetyEvidence,"safety evidence",1000), allergens, allergenVerification, minimumStockLevel: decimal(v.minimumStockLevel,"minimum stock level") };
  if (p.categoryId && p.categoryName) throw new InventoryError(422,"Select a category or enter a new one.");
  if (trackingMode === "BULK" && p.quantityPerContainer !== null) throw new InventoryError(422,"Bulk products must not specify container capacity.");
  if (p.unit === "EACH" && ((p.quantityPerContainer && !new Decimal(p.quantityPerContainer).isInteger()) || (p.minimumStockLevel && !new Decimal(p.minimumStockLevel).isInteger()))) throw new InventoryError(422,"Individual pieces must use whole quantities.");
  if (p.minimumDeliveryTemperature && p.maximumDeliveryTemperature && new Decimal(p.minimumDeliveryTemperature).gt(p.maximumDeliveryTemperature)) throw new InventoryError(422,"Minimum temperature cannot exceed maximum temperature.");
  return p;
}

export function parseSupplier(input: unknown): SupplierDraft {
  const v=object(input,["name","accountReference","email","phone"]);
  const email=text(v.email,"supplier email",254);
  if(email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new InventoryError(422,"Check supplier email.");
  return {name:text(v.name,"supplier name",150,true)!,accountReference:text(v.accountReference,"account reference",100),email,phone:text(v.phone,"supplier phone",40)};
}
function reference<T>(input: unknown, parser:(v:unknown)=>T):ReferenceOrDraft<T> { const v=object(input,["id","draft"]); if(v.id && v.draft) throw new InventoryError(422,"Choose an existing record or a new draft."); if(v.id) return {id:uuid(v.id)}; if(v.draft) return {draft:parser(v.draft)}; throw new InventoryError(422,"Select a record or enter its details."); }

function parseBatch(input:unknown):BatchInput {
  const v=object(input,["product","trackingMode","unit","manufacturerBatchNumber","missingBatchReason","quantityQuality","quantityPerContainer","receivedContainerCount","acceptedContainerCount","rejectedContainerCount","quarantinedContainerCount","receivedQuantity","acceptedQuantity","rejectedQuantity","quarantinedQuantity","dateType","printedExpiryDate","missingDateReason","storageLocationId","quarantineStorageLocationId","packagingCondition","deliveryTemperature","dispositionReason","qualityReviewNote","allergenCheckId","cost"]);
  const trackingMode=choice(v.trackingMode,["PACKAGED","BULK"] as const,"tracking mode"); const packaged=trackingMode === "PACKAGED";
  const dateType=choice(v.dateType,["USE_BY","BEST_BEFORE","NOT_APPLICABLE","UNKNOWN"] as const,"date type");
  const printedExpiryDate=text(v.printedExpiryDate,"printed expiry date",10);
  if(printedExpiryDate) { try { if(!/^\d{4}-\d{2}-\d{2}$/.test(printedExpiryDate)) throw new Error(); Temporal.PlainDate.from(printedExpiryDate,{overflow:"reject"}); } catch { throw new InventoryError(422,"Enter a valid printed calendar date."); } }
  const missingDateReason=text(v.missingDateReason,"date explanation",500);
  if((dateType === "USE_BY" || dateType === "BEST_BEFORE") && !printedExpiryDate && !missingDateReason) throw new InventoryError(422,"Record the printed date or explain why it is missing.");
  if((dateType === "UNKNOWN" || dateType === "NOT_APPLICABLE") && (!missingDateReason || printedExpiryDate)) throw new InventoryError(422,"Explain why the date is unknown/not applicable; do not enter an invented date.");
  let cost:BatchInput["cost"]=null;
  if(v.cost !== null && v.cost !== undefined) { const c=object(v.cost,["basis","amount","currency"]); cost={basis:choice(c.basis,["PER_CONTAINER","PER_UNIT","TOTAL_BATCH"] as const,"price basis"),amount:decimal(c.amount,"purchase price",true)!,currency:choice(c.currency,["GBP"] as const,"currency")}; }
  const batch:BatchInput={ product:reference(v.product,parseProduct),trackingMode,unit:choice(v.unit,["G","KG","ML","L","EACH"] as const,"measurement unit"), manufacturerBatchNumber:text(v.manufacturerBatchNumber,"manufacturer batch number",150), missingBatchReason:text(v.missingBatchReason,"batch number explanation",500),quantityQuality:choice(v.quantityQuality,["VERIFIED","ESTIMATED"] as const,"quantity quality"),quantityPerContainer:decimal(v.quantityPerContainer,"quantity per container",packaged,true),receivedContainerCount:count(v.receivedContainerCount,"received containers",packaged),acceptedContainerCount:count(v.acceptedContainerCount,"accepted containers",packaged),rejectedContainerCount:count(v.rejectedContainerCount,"rejected containers",packaged),quarantinedContainerCount:count(v.quarantinedContainerCount,"quarantined containers",packaged),receivedQuantity:decimal(v.receivedQuantity,"received quantity",!packaged,true),acceptedQuantity:decimal(v.acceptedQuantity,"accepted quantity",!packaged),rejectedQuantity:decimal(v.rejectedQuantity,"rejected quantity",!packaged),quarantinedQuantity:decimal(v.quarantinedQuantity,"quarantined quantity",!packaged),dateType,printedExpiryDate,missingDateReason,storageLocationId:v.storageLocationId?uuid(v.storageLocationId,"storage"):null,quarantineStorageLocationId:v.quarantineStorageLocationId?uuid(v.quarantineStorageLocationId,"quarantine storage"):null,packagingCondition:choice(v.packagingCondition,["INTACT","DAMAGED","OPENED","UNKNOWN"] as const,"packaging condition"),deliveryTemperature:signedTemperature(v.deliveryTemperature,"delivery temperature"),dispositionReason:text(v.dispositionReason,"disposition reason",1000),qualityReviewNote:text(v.qualityReviewNote,"quality review",1000),allergenCheckId:v.allergenCheckId?uuid(v.allergenCheckId,"allergen check"):null,cost };
  if(batch.allergenCheckId && "draft" in batch.product) throw new InventoryError(422,"A new product has no allergens to compare the label with yet.");
  if(!batch.manufacturerBatchNumber && !batch.missingBatchReason) throw new InventoryError(422,"Record the manufacturer batch number or why it is unavailable.");
  const q=batchQuantities(batch);
  if(packaged && [batch.receivedQuantity,batch.acceptedQuantity,batch.rejectedQuantity,batch.quarantinedQuantity].some((v)=>v!==null)) throw new InventoryError(422,"Packaged stock uses container counts, not bulk quantity fields.");
  if(!packaged && batch.quantityPerContainer !== null) throw new InventoryError(422,"Bulk stock must not specify container capacity.");
  if((q.rejected.gt(0)||q.quarantined.gt(0)) && !batch.dispositionReason) throw new InventoryError(422,"Explain rejected or quarantined quantities.");
  return batch;
}

export function parseRegistration(input:unknown):RegistrationInput {
  const v=object(input,["expectedLocationId","supplier","receivedAt","invoiceReference","notes","batches","expectedDeliveryId"]);
  if(!Array.isArray(v.batches)||v.batches.length<1||v.batches.length>20) throw new InventoryError(422,"Register between 1 and 20 batches per receipt.");
  const receivedAt=text(v.receivedAt,"received time",50,true)!;
  try { Temporal.Instant.from(receivedAt); } catch { throw new InventoryError(422,"Received time must include an explicit timezone offset."); }
  const batches=v.batches.map(parseBatch);
  if(batches.reduce((n,b)=>n+(b.acceptedContainerCount??0)+(b.quarantinedContainerCount??0),0)>2000) throw new InventoryError(422,"Register at most 2000 retained containers per receipt.");
  return {expectedLocationId:uuid(v.expectedLocationId),supplier:reference(v.supplier,parseSupplier),receivedAt:new Date(receivedAt).toISOString(),invoiceReference:text(v.invoiceReference,"invoice reference",150),notes:text(v.notes,"notes",3000),batches,...(v.expectedDeliveryId?{expectedDeliveryId:uuid(v.expectedDeliveryId,"expected delivery")}:{})};
}
