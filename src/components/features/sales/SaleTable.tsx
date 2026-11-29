"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Receipt } from "lucide-react";
import { getPaginatedSales } from "@/lib/actions/sales";
import Pagination, { PAGE_SIZE } from "@/components/ui/Pagination";
import { EmptyState } from "@/components/ui/motion";
import { usePagination } from "@/lib/hooks/use-pagination";
import SaleRow from "@/components/features/sales/SaleRow";
import SaleItemsModal from "@/components/features/sales/SaleItemsModal";
import { Sale } from "@/lib/types";

/**
 * Start of the chosen date range as an ISO timestamp. Worked out in the
 * browser so "today" means the shop's own day, not the server's.
 */
function dateRangeStart(preset: string | null): string | null {
  if (!preset) return null;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (preset === "last_7_days") start.setDate(start.getDate() - 6);
  else if (preset === "last_30_days") start.setDate(start.getDate() - 29);
  else if (preset === "this_month") start.setDate(1);
  else if (preset !== "today") return null;
  return start.toISOString();
}

interface SaleTableProps {
  refreshKey?: number;
  statusFilter: string | null;
  methodFilter: string | null;
  customerFilter: string | null;
  typeFilter: string | null;
  dateFilter: string | null;
  onOrderChange: () => void;
  /** Opens a sale in the sale form for editing. */
  onEdit: (sale: Sale) => void;
}

export default function SaleTable({
  refreshKey,
  statusFilter,
  methodFilter,
  customerFilter,
  typeFilter,
  dateFilter,
  onOrderChange,
  onEdit,
}: SaleTableProps) {
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalPages, setTotalPages] = useState(1);
  const { currentPage, handlePageChange } = usePagination();
  const [viewingSaleItems, setViewingSaleItems] = useState<Sale | null>(null);

  const searchParams = useSearchParams();
  const searchQuery = searchParams.get("search") || "";

  useEffect(() => {
    // Ignore a slower, older request that lands after a newer one
    let stale = false;
    const fetchData = async () => {
      try {
        const res = await getPaginatedSales(
          currentPage,
          PAGE_SIZE,
          statusFilter,
          methodFilter,
          searchQuery,
          customerFilter,
          typeFilter,
          dateRangeStart(dateFilter)
        );
        if (stale) return;
        setSales(res.data as unknown as Sale[]);
        setTotalPages(Math.ceil(res.total / PAGE_SIZE));
      } catch (err) {
        console.error(err);
      } finally {
        if (!stale) setLoading(false);
      }
    };
    fetchData();
    return () => {
      stale = true;
    };
  }, [
    currentPage,
    refreshKey,
    statusFilter,
    methodFilter,
    customerFilter,
    typeFilter,
    dateFilter,
    searchQuery,
  ]);

  const isFiltered = Boolean(
    statusFilter ||
      methodFilter ||
      customerFilter ||
      typeFilter ||
      dateFilter ||
      searchQuery
  );

  return (
    <>
      <SaleItemsModal
        sale={viewingSaleItems}
        onClose={() => setViewingSaleItems(null)}
      />
      <div className="overflow-x-auto border-t border-line">
        <table className="data-table">
          <thead>
            <tr>
              <th className="hidden md:table-cell">Invoice</th>
              <th>Customer</th>
              <th className="hidden md:table-cell">Date</th>
              <th>Items</th>
              <th className="text-right">Total</th>
              <th className="hidden lg:table-cell">Payment</th>
              <th>Status</th>
              <th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading &&
              sales.length === 0 &&
              [0, 1, 2, 3].map((i) => (
                <tr key={`sk-${i}`}>
                  <td colSpan={8}>
                    <div className="skeleton h-6" />
                  </td>
                </tr>
              ))}
            {sales.map((sale, index) => (
              <SaleRow
                key={sale.id}
                sale={sale}
                index={index}
                onViewItems={() => setViewingSaleItems(sale)}
                onOrderChange={onOrderChange}
                onEdit={() => onEdit(sale)}
              />
            ))}
          </tbody>
        </table>
        {!loading && sales.length === 0 && (
          <EmptyState
            icon={Receipt}
            title={isFiltered ? "No matching sales" : "No sales yet"}
            description={
              isFiltered
                ? "No invoices match the current filters."
                : "Record your first sale to see it here."
            }
          />
        )}
      </div>
      <Pagination
        currentPage={currentPage}
        totalPages={totalPages}
        onPageChange={handlePageChange}
      />
    </>
  );
}
