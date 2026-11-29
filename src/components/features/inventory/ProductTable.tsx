"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PackageSearch } from "lucide-react";
import { getPaginatedProductsByUser } from "@/lib/actions/products";
import Pagination, { PAGE_SIZE } from "@/components/ui/Pagination";
import { EmptyState } from "@/components/ui/motion";
import { usePagination } from "@/lib/hooks/use-pagination";
import ProductRow from "@/components/features/inventory/ProductRow";
import { Product } from "@/lib/types";

interface ProductTableProps {
  selectedFilter: string | null;
  categoryFilter: string | null;
  supplierFilter: string | null;
  refreshKey: number;
}

export default function ProductTable({
  selectedFilter,
  categoryFilter,
  supplierFilter,
  refreshKey,
}: ProductTableProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const { currentPage, handlePageChange } = usePagination();

  const searchParams = useSearchParams();
  const searchQuery = searchParams.get("search") || "";

  useEffect(() => {
    // A filter change also resets the page, so two requests can overlap;
    // only the latest one may update the table.
    let cancelled = false;
    const fetchData = async () => {
      try {
        const res = await getPaginatedProductsByUser(
          currentPage,
          PAGE_SIZE,
          selectedFilter,
          searchQuery,
          categoryFilter,
          supplierFilter
        );
        if (cancelled) return;
        setProducts(res.data);
        setTotalPages(Math.ceil(res.total / PAGE_SIZE));
      } catch (err) {
        console.error(err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchData();
    return () => {
      cancelled = true;
    };
  }, [
    currentPage,
    selectedFilter,
    categoryFilter,
    supplierFilter,
    refreshKey,
    searchQuery,
  ]);

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th>Product</th>
              <th className="hidden lg:table-cell">Type</th>
              <th className="hidden md:table-cell">Supplier</th>
              <th className="hidden lg:table-cell text-right">Cost</th>
              <th className="hidden md:table-cell text-right">Price</th>
              <th className="text-right">Qty</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {loading &&
              products.length === 0 &&
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={`sk-${i}`}>
                  <td colSpan={7}>
                    <div className="skeleton h-9" />
                  </td>
                </tr>
              ))}
            {products.map((product, i) => (
              <ProductRow key={product.id} product={product} index={i} />
            ))}
          </tbody>
        </table>
        {!loading && products.length === 0 && (
          <EmptyState
            icon={PackageSearch}
            title="No products found"
            description={
              searchQuery || selectedFilter || categoryFilter || supplierFilter
                ? "Try a different search or filter."
                : "Add your first product to start tracking stock."
            }
          />
        )}
      </div>
      <Pagination
        currentPage={currentPage}
        totalPages={totalPages}
        onPageChange={handlePageChange}
      />
    </div>
  );
}
