import type { AllergenLabel } from "@/lib/allergens/allergens";

export type Unit = "G" | "KG" | "ML" | "L" | "EACH";
export type TrackingMode = "PACKAGED" | "BULK";
export type StorageType = "AMBIENT" | "CHILLED" | "FROZEN";
export type Verification = "UNKNOWN" | "UNVERIFIED" | "VERIFIED";
export type ProductDraft = {
  name: string; brand: string | null; categoryId: string | null; categoryName: string | null;
  barcode: string | null; packagingType: string | null; trackingMode: TrackingMode;
  quantityPerContainer: string | null; unit: Unit; storageType: StorageType;
  storageInstructions: string | null; temperatureCheckRequired: boolean;
  minimumDeliveryTemperature: string | null; maximumDeliveryTemperature: string | null;
  manufacturerOpeningInstructions: string | null; openingLifeHours: string | null;
  afterOpeningStorageType: StorageType | null; afterOpeningStorageInstructions: string | null;
  openingRuleEvidence: string | null;
  openingRuleVerification: Verification; safetyEvidence: string | null;
  allergens: string[] | null; allergenVerification: Verification; minimumStockLevel: string | null;
};
export type SupplierDraft = { name: string; accountReference: string | null; email: string | null; phone: string | null };
export type ReferenceOrDraft<T> = { id: string } | { draft: T };
export type BatchInput = {
  product: ReferenceOrDraft<ProductDraft>; trackingMode: TrackingMode; unit: Unit;
  manufacturerBatchNumber: string | null; missingBatchReason: string | null;
  quantityQuality: "VERIFIED" | "ESTIMATED"; quantityPerContainer: string | null;
  receivedContainerCount: number | null; acceptedContainerCount: number | null;
  rejectedContainerCount: number | null; quarantinedContainerCount: number | null;
  receivedQuantity: string | null; acceptedQuantity: string | null; rejectedQuantity: string | null; quarantinedQuantity: string | null;
  dateType: "USE_BY" | "BEST_BEFORE" | "NOT_APPLICABLE" | "UNKNOWN";
  printedExpiryDate: string | null; missingDateReason: string | null;
  storageLocationId: string | null; quarantineStorageLocationId: string | null;
  packagingCondition: "INTACT" | "DAMAGED" | "OPENED" | "UNKNOWN";
  deliveryTemperature: string | null; dispositionReason: string | null; qualityReviewNote: string | null;
  /** The allergen check this batch's own label was read against, or null when nobody compared it. */
  allergenCheckId: string | null;
  cost: { basis: "PER_CONTAINER" | "PER_UNIT" | "TOTAL_BATCH"; amount: string; currency: "GBP" } | null;
};
export type RegistrationInput = {
  expectedLocationId: string; supplier: ReferenceOrDraft<SupplierDraft>;
  receivedAt: string; invoiceReference: string | null; notes: string | null; batches: BatchInput[];
  /** The expected delivery this one fulfils. Left out, not null, so earlier saved requests still match on a retry. */
  expectedDeliveryId?: string;
};
export type LocationOption = { id: string; name: string; organisationId: string; organisationName: string; timeZone: string; currency: string; access: "MANAGER" | "STAFF"; canRegisterStock: boolean; canManage: boolean };
export type InventoryBootstrap = { available: boolean; locations: LocationOption[]; selectedId: string; organisations: { id: string; name: string; role: string }[] };
/** What a person receiving stock compares the label with. Missing for a product that was never checked. */
export type DeliveryAllergens = { checkId: string; status: "VERIFIED"; label: AllergenLabel } | { status: "ON_HOLD"; reason: string };
export type ProductOption = ProductDraft & { id: string; allergenCheck?: DeliveryAllergens | null };
export type OpeningRuleInput = Pick<ProductDraft, "manufacturerOpeningInstructions" | "openingLifeHours" | "openingRuleVerification" | "afterOpeningStorageType" | "afterOpeningStorageInstructions" | "openingRuleEvidence">;
export type StorageOption = { id: string; name: string; type: StorageType; quarantine: boolean };
export type RegistrationResult = { receiptId: string; batchIds: string[]; batchCodes: string[]; containerCount: number; replayed: boolean;
  /** Managers only: which delivery an already imported file belongs to. */
  original?: { supplier: { id: string; name: string }; recordedAt: string } };
