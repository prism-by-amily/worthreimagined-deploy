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
  cost: { basis: "PER_CONTAINER" | "PER_UNIT" | "TOTAL_BATCH"; amount: string; currency: "GBP" } | null;
};
export type RegistrationInput = {
  expectedLocationId: string; supplier: ReferenceOrDraft<SupplierDraft>;
  receivedAt: string; invoiceReference: string | null; notes: string | null; batches: BatchInput[];
};
export type LocationOption = { id: string; name: string; organisationId: string; organisationName: string; timeZone: string; currency: string; canRegisterStock: boolean; canManage: boolean };
export type InventoryBootstrap = { available: boolean; locations: LocationOption[]; selectedId: string; organisations: { id: string; name: string; role: string }[] };
export type ProductOption = ProductDraft & { id: string };
export type StorageOption = { id: string; name: string; type: StorageType; quarantine: boolean };
export type RegistrationResult = { receiptId: string; batchIds: string[]; batchCodes: string[]; containerCount: number; replayed: boolean };
