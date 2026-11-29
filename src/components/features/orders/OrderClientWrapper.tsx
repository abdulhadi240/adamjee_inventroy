"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { SlidersHorizontal, Truck } from "lucide-react";
import AddOrder from "@/components/features/orders/AddOrder";
import OrderTable from "@/components/features/orders/OrderTable";
import OverallOrders from "@/components/features/orders/OverallOrders";
import FilterDropdown, { DropdownOption } from "@/components/ui/FilterDropdown";
import { usePagination } from "@/lib/hooks/use-pagination";
import { AnimatedCard, PageHeader } from "@/components/ui/motion";
import { OrderStatsData, ProductOption, SupplierOption } from "@/lib/types";
import { ORDER_STATUSES } from "@/lib/constants";

const filterOptions: DropdownOption[] = [
  { label: "Open (Pending + Shipped)", value: null },
  { label: "All", value: "All" },
  ...ORDER_STATUSES,
];

/** Stands for "orders with no supplier"; real supplier ids are numbers. */
const NO_SUPPLIER = "none";

export default function OrderClientWrapper({
  products,
  suppliers,
  stats,
}: {
  products: ProductOption[];
  suppliers: SupplierOption[];
  stats: OrderStatsData;
}) {
  const router = useRouter();
  const [selectedFilter, setSelectedFilter] = useState<string | null>(null);
  const [supplierFilter, setSupplierFilter] = useState<string | null>(null);
  const { resetPage } = usePagination();
  const [refreshKey, setRefreshKey] = useState(0);
  const triggerRefresh = () => {
    setRefreshKey((prevKey) => prevKey + 1);
    // Re-fetch the server-rendered stat tiles too
    router.refresh();
  };

  const filterLabel =
    filterOptions.find((o) => o.value === selectedFilter)?.label ?? "Filter";

  const supplierOptions = useMemo<DropdownOption[]>(
    () => [
      { label: "All suppliers", value: null },
      ...suppliers.map((s) => ({
        label: s.supplier_name,
        value: String(s.id),
      })),
      { label: "No supplier", value: NO_SUPPLIER },
    ],
    [suppliers]
  );

  // Any filter change starts the list again from page 1
  const changeFilter =
    (setFilter: (value: string | null) => void) => (value: string | null) => {
      setFilter(value);
      resetPage();
    };

  const hasActiveFilters = selectedFilter !== null || supplierFilter !== null;

  const clearFilters = () => {
    setSelectedFilter(null);
    setSupplierFilter(null);
    resetPage();
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Purchase Orders"
        description="Restock from your suppliers. Completing an order adds its items to stock."
        actions={
          <AddOrder
            products={products}
            suppliers={suppliers}
            onOrderChange={triggerRefresh}
          />
        }
      />

      <OverallOrders
        pendingCount={stats.pending_count}
        shippedCount={stats.shipped_count}
        pendingValue={stats.pending_value}
        completed30dCount={stats.completed_30d_count}
      />

      <AnimatedCard flush>
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
          <div>
            <h2 className="card-title">Orders</h2>
            <p className="card-subtitle mt-0.5">
              {selectedFilter === null
                ? "Showing open orders"
                : `Showing ${filterLabel.toLowerCase()} orders`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <FilterDropdown
              label={selectedFilter === null ? "Open" : filterLabel}
              icon={<SlidersHorizontal />}
              options={filterOptions}
              onSelectFilter={changeFilter(setSelectedFilter)}
              selected={selectedFilter}
            />
            <FilterDropdown
              label={
                supplierOptions.find((o) => o.value === supplierFilter)
                  ?.label ?? "All suppliers"
              }
              icon={<Truck />}
              options={supplierOptions}
              onSelectFilter={changeFilter(setSupplierFilter)}
              selected={supplierFilter}
              searchable
              searchPlaceholder="Search suppliers…"
            />
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="cursor-pointer px-2 text-sm font-semibold text-navy-600 transition-colors hover:text-navy-800 hover:underline"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>
        <OrderTable
          selectedFilter={selectedFilter}
          supplierFilter={supplierFilter}
          refreshKey={refreshKey}
          onOrderChange={triggerRefresh}
        />
      </AnimatedCard>
    </div>
  );
}
