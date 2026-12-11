// Deliberately separate from real inventory and forecast data. These fixtures
// are used only by the explicitly labelled Redistribution prototype.
export type OfferStatus = "available" | "awaiting" | "collected";
export type OfferKind = "product" | "meal";
export type OfferMode = "donation" | "sale";
export type OfferAudience = "everyone" | "organisations" | "individuals";
export type CollectionDay = "today" | "tomorrow";

export interface DemoStock {
  id: string;
  name: string;
  kind: OfferKind;
  origin: string;
  location: string;
  quantity: number;
  unit: "kg" | "loaves" | "portions" | "pots" | "boxes";
  dateLabel: string;
  latestCollectionDay: CollectionDay;
  allergens: string;
  storage: string;
}

export interface DemoOffer {
  id: string;
  stockId: string;
  quantity: number;
  mode: OfferMode;
  pricePence: number;
  audience: OfferAudience;
  day: CollectionDay;
  start: string;
  end: string;
  status: OfferStatus;
  recipient?: string;
  notes: string;
}

export const statusLabels: Record<OfferStatus, string> = {
  available: "Available", awaiting: "Awaiting collection", collected: "Collected",
};
export const audienceLabels: Record<OfferAudience, string> = {
  everyone: "Organisations & individuals", organisations: "Organisations only", individuals: "Individuals only",
};

export const demoStock: DemoStock[] = [
  { id: "carrots", name: "Seasonal carrots", kind: "product", origin: "Original product", location: "Riverside Restaurant", quantity: 40, unit: "kg", dateLabel: "Best before tomorrow", latestCollectionDay: "tomorrow", allergens: "No declared allergens in this sample", storage: "Keep refrigerated. Wash before use." },
  { id: "bread", name: "Sourdough loaves", kind: "product", origin: "Original product", location: "Riverside Restaurant", quantity: 30, unit: "loaves", dateLabel: "Best before tomorrow", latestCollectionDay: "tomorrow", allergens: "Wheat (gluten)", storage: "Store in a cool, dry place." },
  { id: "soup", name: "Roasted tomato soup", kind: "meal", origin: "Internal kitchen", location: "Riverside Restaurant", quantity: 48, unit: "portions", dateLabel: "Prepared today · Use by today", latestCollectionDay: "today", allergens: "Milk, celery", storage: "Keep refrigerated. Follow the sample label's reheating instructions." },
  { id: "curry", name: "Vegetable & chickpea curry", kind: "meal", origin: "Partner kitchen", location: "Neighbourhood Community Kitchen", quantity: 60, unit: "portions", dateLabel: "Prepared today · Use by today", latestCollectionDay: "today", allergens: "Mustard", storage: "Keep refrigerated. Follow the sample label's reheating instructions." },
  { id: "yogurt", name: "Natural yogurt pots", kind: "product", origin: "Original product", location: "Market Street Café", quantity: 36, unit: "pots", dateLabel: "Use by tomorrow", latestCollectionDay: "tomorrow", allergens: "Milk", storage: "Keep refrigerated in the original sealed packaging." },
  { id: "fruit", name: "Mixed fruit boxes", kind: "product", origin: "Original product", location: "Market Street Café", quantity: 20, unit: "boxes", dateLabel: "Quality checked today", latestCollectionDay: "tomorrow", allergens: "No declared allergens in this sample", storage: "Store in a cool place. Wash fruit before eating." },
];

export const demoOffers: DemoOffer[] = [
  { id: "DEMO-1001", stockId: "carrots", quantity: 12, mode: "donation", pricePence: 0, audience: "everyone", day: "today", start: "14:00", end: "17:00", status: "available", notes: "Loose carrots. Please bring suitable collection containers." },
  { id: "DEMO-1002", stockId: "bread", quantity: 10, mode: "sale", pricePence: 150, audience: "everyone", day: "today", start: "15:00", end: "18:00", status: "available", notes: "Individually wrapped loaves. Collect from the main counter." },
  { id: "DEMO-1003", stockId: "soup", quantity: 24, mode: "donation", pricePence: 0, audience: "organisations", day: "today", start: "16:00", end: "17:00", status: "awaiting", recipient: "Oak Community Food Hub", notes: "Packed in labelled individual portions. Chilled transport required." },
  { id: "DEMO-1004", stockId: "curry", quantity: 30, mode: "sale", pricePence: 250, audience: "everyone", day: "today", start: "17:00", end: "19:00", status: "available", notes: "Prepared by our partner kitchen. Collect from the kitchen reception." },
  { id: "DEMO-1005", stockId: "yogurt", quantity: 18, mode: "donation", pricePence: 0, audience: "individuals", day: "tomorrow", start: "09:00", end: "11:00", status: "awaiting", recipient: "Alex M. · Individual", notes: "Sealed 150 g pots. Please bring a cool bag." },
  { id: "DEMO-1006", stockId: "fruit", quantity: 12, mode: "donation", pricePence: 0, audience: "organisations", day: "today", start: "10:00", end: "12:00", status: "collected", recipient: "Oak Community Food Hub", notes: "Mixed apples, pears and oranges in reusable boxes." },
];

export function remainingDemoQuantity(stock: DemoStock, offers: DemoOffer[]) {
  // All offers allocate stock, including completed handovers. Collection does
  // not return consumed stock to this demo pool.
  const allocated = offers.filter((offer) => offer.stockId === stock.id).reduce((sum, offer) => sum + offer.quantity, 0);
  return Math.max(0, Math.round((stock.quantity - allocated) * 10) / 10);
}

export function formatQuantity(quantity: number, unit: DemoStock["unit"]) {
  const label = quantity === 1 ? ({ kg: "kg", loaves: "loaf", portions: "portion", pots: "pot", boxes: "box" } as const)[unit] : unit;
  return `${quantity.toLocaleString("en-GB", { maximumFractionDigits: 1 })} ${label}`;
}

export function formatPrice(pence: number) {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(pence / 100);
}

export function priceUnit(unit: DemoStock["unit"]) {
  return ({ kg: "kg", loaves: "loaf", portions: "portion", pots: "pot", boxes: "box" } as const)[unit];
}
