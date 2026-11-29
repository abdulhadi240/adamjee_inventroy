"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Boxes, ScanLine, Tag, Truck } from "lucide-react";
import AddProduct from "@/components/features/inventory/AddProduct";
import ProductTable from "@/components/features/inventory/ProductTable";
import FilterDropdown, { DropdownOption } from "@/components/ui/FilterDropdown";
import { AnimatedCard, PageHeader } from "@/components/ui/motion";
import { getAllCategories } from "@/lib/actions/categories";
import { usePagination } from "@/lib/hooks/use-pagination";

type SupplierOption = {
  id: string;
  supplier_name: string;
  contact_number: number;
};

/** Understood by getPaginatedProductsByUser as "has no category / supplier". */
const NONE_VALUE = "__none__";

const stockOptions: DropdownOption[] = [
  { label: "All", value: null },
  { label: "In stock", value: "In-Stock" },
  { label: "Low stock", value: "Low Stock" },
  { label: "Out of stock", value: "Out of Stock" },
];

export default function InventoryClientWrapper({
  suppliers,
  overview,
}: {
  suppliers: SupplierOption[];
  overview?: React.ReactNode;
}) {
  const [selectedFilter, setSelectedFilter] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [supplierFilter, setSupplierFilter] = useState<string | null>(null);
  const [categoryNames, setCategoryNames] = useState<string[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const triggerRefresh = () => setRefreshKey((prevKey) => prevKey + 1);
  const { resetPage } = usePagination();

  // Reloaded after a product is added, since that can create a new category
  useEffect(() => {
    let cancelled = false;
    getAllCategories()
      .then((categories) => {
        if (!cancelled) setCategoryNames(categories.map((c) => c.name));
      })
      .catch((err) => console.error(err));
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const categoryOptions = useMemo<DropdownOption[]>(
    () => [
      { label: "All categories", value: null },
      ...categoryNames.map((name) => ({ label: name, value: name })),
      { label: "Uncategorized", value: NONE_VALUE },
    ],
    [categoryNames]
  );

  const supplierOptions = useMemo<DropdownOption[]>(
    () => [
      { label: "All suppliers", value: null },
      ...suppliers.map((s) => ({ label: s.supplier_name, value: s.id })),
      { label: "No supplier", value: NONE_VALUE },
    ],
    [suppliers]
  );

  // Every filter change goes back to page 1
  const changeFilter =
    (setter: (value: string | null) => void) => (value: string | null) => {
      setter(value);
      resetPage();
    };

  const clearFilters = () => {
    setSelectedFilter(null);
    setCategoryFilter(null);
    setSupplierFilter(null);
    resetPage();
  };

  const stockLabel =
    selectedFilter &&
    stockOptions.find((o) => o.value === selectedFilter)?.label;
  // Falls back to the stored name while the category list is still loading
  const categoryLabel =
    categoryFilter &&
    (categoryOptions.find((o) => o.value === categoryFilter)?.label ??
      categoryFilter);
  const supplierLabel =
    supplierFilter &&
    supplierOptions.find((o) => o.value === supplierFilter)?.label;

  const hasFilters = Boolean(
    selectedFilter || categoryFilter || supplierFilter
  );
  const summary =
    [stockLabel, categoryLabel, supplierLabel].filter(Boolean).join(" · ") ||
    "All products";

  return (
    <div>
      <PageHeader
        title="Inventory"
        description="Track stock levels, pricing and suppliers for every product."
        actions={
          <>
            <Link
              href="/inventory/import"
              className="inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-line bg-white px-4.5 text-sm font-semibold text-ink transition-colors duration-150 hover:border-navy-200 hover:bg-navy-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-navy-500/20"
            >
              <ScanLine className="size-4" />
              Bulk import
            </Link>
            <AddProduct suppliers={suppliers} onOrderChange={triggerRefresh} />
          </>
        }
      />

      {overview}

      <AnimatedCard flush className="mt-4 overflow-hidden">
        <div className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h2 className="card-title">Products</h2>
            <p className="card-subtitle mt-0.5">
              Showing: <span className="font-medium text-ink">{summary}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 lg:justify-end">
            <FilterDropdown
              label={stockLabel || "Stock"}
              icon={<Boxes />}
              options={stockOptions}
              selected={selectedFilter}
              onSelectFilter={changeFilter(setSelectedFilter)}
            />
            <FilterDropdown
              label={categoryLabel || "Category"}
              icon={<Tag />}
              options={categoryOptions}
              selected={categoryFilter}
              onSelectFilter={changeFilter(setCategoryFilter)}
              searchable
              searchPlaceholder="Search categories…"
            />
            <FilterDropdown
              label={supplierLabel || "Supplier"}
              icon={<Truck />}
              options={supplierOptions}
              selected={supplierFilter}
              onSelectFilter={changeFilter(setSupplierFilter)}
              searchable
              searchPlaceholder="Search suppliers…"
            />
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="cursor-pointer px-2 text-sm font-medium text-muted transition-colors hover:text-ink"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>
        <ProductTable
          selectedFilter={selectedFilter}
          categoryFilter={categoryFilter}
          supplierFilter={supplierFilter}
          refreshKey={refreshKey}
        />
      </AnimatedCard>
    </div>
  );
}
