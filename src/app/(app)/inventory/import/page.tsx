import { getAllProductsForSelect } from "@/lib/actions/products";
import { getAllSuppliers } from "@/lib/actions/suppliers";
import { getAllCategories } from "@/lib/actions/categories";
import { getBundleFormOptions } from "@/lib/actions/bundles";
import BulkImport from "@/components/features/inventory/BulkImport";

export const metadata = { title: "Bulk import" };

export default async function BulkImportPage() {
  const [products, suppliers, categories, bundleOptions] = await Promise.all([
    getAllProductsForSelect(),
    getAllSuppliers(),
    getAllCategories(),
    getBundleFormOptions(),
  ]);

  // A line can only restock a standalone product, never a bundle's own product
  const standalone = new Set(bundleOptions.products.map((p) => p.id));

  return (
    <BulkImport
      products={products
        .filter((p) => standalone.has(Number(p.id)))
        .map((p) => ({
          id: Number(p.id),
          product_name: p.product_name,
          product_type: p.product_type ?? "",
          amount_stock: p.amount_stock,
          sell_price: Number(p.sell_price),
        }))}
      suppliers={suppliers.map((s) => ({
        id: Number(s.id),
        supplier_name: s.supplier_name,
      }))}
      categories={categories.map((c) => c.name)}
      bundleTypes={bundleOptions.types}
      componentNames={bundleOptions.componentNames}
    />
  );
}
