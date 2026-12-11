import { PrismLoader } from "@/components/prism-loader";

export default function ExpiryManagementLoading() {
  return <><div className="app-page-heading"><h1>Expiry Management</h1><p>Printed dates, organised for your next stock check.</p></div><PrismLoader large label="Checking your stock dates…" /></>;
}
