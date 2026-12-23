import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { activeContext } from "@/lib/inventory/context";
import { guardPage } from "@/lib/inventory/page-guard";
import { InventoryError } from "@/lib/inventory/errors";
import { getProductOpeningRule } from "@/lib/inventory/product-opening-rules";
import { uuid } from "@/lib/inventory/validation";
import { ProductOpeningRuleForm } from "@/components/inventory/product-opening-rule-form";
import { ProductActionPlans } from "@/components/expiry/product-action-plans";

export const metadata: Metadata = { title: "Product opening rule" };
async function load(id: string) {
  try {
    const context = await activeContext("catalogue");
    const product = await getProductOpeningRule(context, uuid(id, "product"));
    return { product, context, canManage: context.canManage };
  } catch (error) {
    if (error instanceof InventoryError) {
      if (error.status === 401) redirect("/auth/sign-in");
      if (error.status === 403 && error.fields.email === "EMAIL_NOT_VERIFIED") redirect("/auth/verify-email");
      if (error.status === 409) redirect("/inventory");
      if ([404, 422].includes(error.status)) notFound();
    }
    throw error;
  }
}
export default async function ProductOpeningRulePage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  await guardPage("catalogue");
  const { product, context, canManage } = await load((await params).id);
  return <><div className="app-page-heading"><h1>{product.name}</h1><p>Product opening rule · Set the exact duration and storage required after opening.</p></div><ProductActionPlans context={context} productId={product.id} productName={product.name} /><ProductOpeningRuleForm key={product.id} product={product} canManage={canManage} /></>;
}
