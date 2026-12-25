import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { SupplierDetails } from "@/components/suppliers/supplier-details";
import styles from "@/components/suppliers/suppliers.module.css";
import { activeContext } from "@/lib/inventory/context";
import { InventoryError } from "@/lib/inventory/errors";
import { guardPage } from "@/lib/inventory/page-guard";
import { uuid } from "@/lib/inventory/validation";
import { listExpected } from "@/lib/suppliers/expected-service";
import { getSupplier } from "@/lib/suppliers/service";
import { pageNumber } from "@/lib/suppliers/suppliers";

export const metadata: Metadata = { title: "Supplier" };
async function load(id: string, page: number) {
  try {
    const context = await activeContext("catalogue"), supplierId = uuid(id, "supplier");
    const [details, expected] = await Promise.all([getSupplier(context, supplierId, page), listExpected(context, supplierId)]);
    return { details, expected, now: new Date().toISOString() };
  }
  catch (error) {
    if (error instanceof InventoryError) {
      if (error.status === 401) redirect("/auth/sign-in");
      if (error.status === 403 && error.fields.email === "EMAIL_NOT_VERIFIED") redirect("/auth/verify-email");
      if (error.status === 409) redirect("/suppliers");
      if ([404, 422].includes(error.status)) notFound();
    }
    throw error;
  }
}
export default async function SupplierPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  await guardPage("catalogue");
  const { details, expected, now } = await load((await params).id, pageNumber(await searchParams));
  return <div className={styles.page}>
    <div className="app-page-heading"><h1>{details.supplier.name}</h1><p><Link href="/suppliers">All suppliers</Link></p></div>
    <SupplierDetails key={`${details.supplier.id}/${details.locationId}`} details={details} expected={expected} now={now} />
  </div>;
}
