"use server";

import { revalidatePath } from "next/cache";
import { createClientServer } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/auth";
import { BulkImportItem, MAX_IMPORT_BUNDLES } from "@/lib/bulk-import";
import { FormState } from "@/lib/types";

const MAX_ITEMS = 300;

/**
 * Saves a reviewed bulk import: restocks the existing products picked for a
 * line and creates the rest, all or nothing.
 */
export async function bulkImportProducts(
  items: BulkImportItem[],
  supplierId: number | null,
): Promise<FormState<{ created: number; updated: number; bundles: number }>> {
  const supabase = await createClientServer();
  const user = await getAuthUser(supabase);
  if (!user) return { success: false, message: "Not authenticated." };

  if (!Array.isArray(items) || items.length === 0) {
    return { success: false, message: "There is nothing to import." };
  }
  if (items.length > MAX_ITEMS) {
    return {
      success: false,
      message: `Import at most ${MAX_ITEMS} items at a time.`,
    };
  }

  const isAmount = (n: unknown): n is number =>
    typeof n === "number" && Number.isFinite(n) && n >= 0;

  const payload = [];
  let bundleUnits = 0;
  for (const [index, item] of items.entries()) {
    const line = `Line ${index + 1}`;
    const product_name = String(item.product_name ?? "").trim();

    if (!product_name) {
      return { success: false, message: `${line} needs a name.` };
    }
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      return {
        success: false,
        message: `${line} (${product_name}) needs a quantity above zero.`,
      };
    }
    if (!isAmount(item.buy_price)) {
      return {
        success: false,
        message: `${line} (${product_name}) needs a valid cost.`,
      };
    }
    if (item.sell_price !== null && !isAmount(item.sell_price)) {
      return {
        success: false,
        message: `${line} (${product_name}) has an invalid sell price.`,
      };
    }
    if (item.product_id !== null && !Number.isInteger(item.product_id)) {
      return {
        success: false,
        message: `${line} points at an unknown product.`,
      };
    }

    if (
      item.supplier_id !== undefined &&
      item.supplier_id !== null &&
      !Number.isInteger(item.supplier_id)
    ) {
      return { success: false, message: `${line} has an unknown supplier.` };
    }

    // A bundle line becomes one bundle per unit, each with the same parts
    let bundle: BulkImportItem["bundle"];
    if (item.bundle) {
      const type = String(item.bundle.type ?? "").trim();
      if (!type) {
        return {
          success: false,
          message: `${line} (${product_name}) needs a bundle type, e.g. PC.`,
        };
      }
      const components = [];
      for (const part of item.bundle.components ?? []) {
        const name = String(part.name ?? "").trim();
        if (!name) {
          return {
            success: false,
            message: `${line} (${product_name}) has a part without a name.`,
          };
        }
        if (!Number.isInteger(part.quantity) || part.quantity <= 0) {
          return {
            success: false,
            message: `${line} (${product_name}): "${name}" needs a quantity above zero.`,
          };
        }
        if (!isAmount(part.unit_cost)) {
          return {
            success: false,
            message: `${line} (${product_name}): "${name}" has an invalid cost.`,
          };
        }
        components.push({
          name,
          model: String(part.model ?? "").trim(),
          quantity: part.quantity,
          unit_cost: part.unit_cost,
        });
      }
      bundle = { type, components };
      bundleUnits += item.quantity;
    }

    payload.push({
      ...(bundle && { bundle }),
      // Only sent when the line has its own choice, so the default applies otherwise
      ...(item.supplier_id !== undefined && { supplier_id: item.supplier_id }),
      ...(item.product_image && { product_image: item.product_image }),
      // A bundle is always a new unit, never a restock of an existing product
      product_id: bundle ? null : item.product_id,
      product_name,
      product_type: String(item.product_type ?? "").trim(),
      product_category: String(item.product_category ?? "").trim(),
      quantity: item.quantity,
      buy_price: item.buy_price,
      sell_price: item.sell_price,
    });
  }

  if (bundleUnits > MAX_IMPORT_BUNDLES) {
    return {
      success: false,
      message: `This would create ${bundleUnits} bundles; the limit is ${MAX_IMPORT_BUNDLES} per import. Import some lines as plain products, or split the import.`,
    };
  }

  const { data, error } = await supabase.rpc("bulk_upsert_products", {
    p_items: payload,
    p_supplier_id: supplierId,
  });

  if (error) {
    console.error("Bulk import failed:", error.message);
    return { success: false, message: error.message };
  }

  const result = (data ?? {}) as {
    created?: number;
    updated?: number;
    bundles?: number;
  };
  const created = result.created ?? 0;
  const updated = result.updated ?? 0;
  const bundles = result.bundles ?? 0;

  revalidatePath("/inventory");
  revalidatePath("/dashboard");
  revalidatePath("/categories");
  revalidatePath("/bundles");

  const parts = [];
  if (created)
    parts.push(`${created} new ${created === 1 ? "product" : "products"}`);
  if (updated) parts.push(`${updated} restocked`);
  if (bundles) parts.push(`${bundles} ${bundles === 1 ? "bundle" : "bundles"}`);
  return {
    success: true,
    message: `Import saved: ${parts.join(", ")}.`,
    data: { created, updated, bundles },
  };
}
