import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { ProductAllergenChecks } from "@/components/allergens/product-allergens";
import styles from "@/components/allergens/allergens.module.css";
import { getProductAllergens } from "@/lib/allergens/service";
import { activeContext } from "@/lib/inventory/context";
import { InventoryError } from "@/lib/inventory/errors";
import { guardPage } from "@/lib/inventory/page-guard";
import { uuid } from "@/lib/inventory/validation";

export const metadata: Metadata = { title: "Product allergens" };
async function load(id: string) {
  try { return await getProductAllergens(await activeContext("catalogue"), uuid(id, "product")); }
  catch (error) {
    if (error instanceof InventoryError) {
      if (error.status === 401) redirect("/auth/sign-in");
      if (error.status === 403 && error.fields.email === "EMAIL_NOT_VERIFIED") redirect("/auth/verify-email");
      if (error.status === 409) redirect("/allergens");
      if ([404, 422].includes(error.status)) notFound();
    }
    throw error;
  }
}
export default async function ProductAllergensPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  await guardPage("catalogue");
  const product = await load((await params).id);
  return <div className={styles.page}>
    <div className="app-page-heading"><h1>{product.name}</h1><p>{product.brand && `${product.brand}. `}<Link href="/allergens">All allergens</Link></p></div>
    <ProductAllergenChecks key={`${product.id}/${product.locationId}`} initial={product} />
  </div>;
}
