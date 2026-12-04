"use client";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, CreditCard, ListFilter, Tag, User } from "lucide-react";
import AddSale from "./AddSale";
import SaleTable from "./SaleTable";
import PaymentTable from "./PaymentTable";
import OverallSales from "./OverallSales";
import FilterDropdown, { DropdownOption } from "@/components/ui/FilterDropdown";
import { usePagination } from "@/lib/hooks/use-pagination";
import { AnimatedCard, CardHeader, PageHeader } from "@/components/ui/motion";
import {
  ProductOption,
  CustomerOption,
  SupplierOption,
  Sale,
  SalesStatsData,
} from "@/lib/types";
import { PAYMENT_METHODS, PAYMENT_STATUSES } from "@/lib/constants";

const statusOptions: DropdownOption[] = [
  { label: "All statuses", value: null },
  ...PAYMENT_STATUSES,
];

const methodOptions: DropdownOption[] = [
  { label: "All methods", value: null },
  ...PAYMENT_METHODS,
  // A sale paid with more than one method, e.g. part cash, part transfer
  { label: "Split", value: "Split" },
];

/** Stands for "sales with no customer"; real customer ids are numbers. */
const WALK_IN = "walk_in";

const typeOptions: DropdownOption[] = [
  { label: "All sales", value: null },
  { label: "With replacement", value: "replacement" },
  { label: "With third-party item", value: "third_party" },
];

const dateOptions: DropdownOption[] = [
  { label: "Any date", value: null },
  { label: "Today", value: "today" },
  { label: "Last 7 days", value: "last_7_days" },
  { label: "Last 30 days", value: "last_30_days" },
  { label: "This month", value: "this_month" },
];

export default function SaleClientWrapper({
  products,
  customers,
  suppliers,
  stats,
}: {
  products: ProductOption[];
  customers: CustomerOption[];
  suppliers: SupplierOption[];
  stats: SalesStatsData;
}) {
  const router = useRouter();
  const [refreshKey, setRefreshKey] = useState(0);
  // The sale opened in the form for editing, if any
  const [editingSale, setEditingSale] = useState<Sale | null>(null);
  const closeEdit = useCallback(() => setEditingSale(null), []);
  const triggerRefresh = () => {
    setRefreshKey((prevKey) => prevKey + 1);
    // Re-fetch server data (stats, product stock levels)
    router.refresh();
  };

  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [methodFilter, setMethodFilter] = useState<string | null>(null);
  const [customerFilter, setCustomerFilter] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<string | null>(null);
  const [dateFilter, setDateFilter] = useState<string | null>(null);
  // "invoices": one row per sale. "payments": one row per payment received.
  const [view, setView] = useState<"invoices" | "payments">("invoices");
  const { resetPage } = usePagination();

  const changeView = (next: "invoices" | "payments") => {
    setView(next);
    resetPage();
  };

  const customerOptions = useMemo<DropdownOption[]>(
    () => [
      { label: "All customers", value: null },
      { label: "Walk-in", value: WALK_IN },
      ...customers.map((c) => ({
        label: c.name,
        value: String(c.id),
        hint: c.contact_number ? String(c.contact_number) : undefined,
      })),
    ],
    [customers],
  );

  // Any filter change starts the list again from page 1
  const changeFilter =
    (setFilter: (value: string | null) => void) => (value: string | null) => {
      setFilter(value);
      resetPage();
    };

  const hasActiveFilters = Boolean(
    statusFilter || methodFilter || customerFilter || typeFilter || dateFilter,
  );

  const clearFilters = () => {
    setStatusFilter(null);
    setMethodFilter(null);
    setCustomerFilter(null);
    setTypeFilter(null);
    setDateFilter(null);
    resetPage();
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Sales"
        description="Record invoices and track what's going out of stock."
        actions={
          <AddSale
            products={products}
            customers={customers}
            suppliers={suppliers}
            onSaleChange={triggerRefresh}
            editSale={editingSale}
            onEditClose={closeEdit}
          />
        }
      />

      <OverallSales stats={stats} />

      <AnimatedCard flush className="overflow-hidden">
        <div className="flex flex-col gap-4 p-5 pb-4">
          {/* Title and view switch on one line, filters on their own below */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardHeader
              title="Transactions"
              subtitle={
                view === "payments"
                  ? "Each payment on the day it was received"
                  : "Edit or delete any invoice; deleting puts its stock back"
              }
              className="mb-0"
            />
            <div
              role="group"
              aria-label="Show"
              className="inline-flex w-fit gap-1 rounded-full border border-line bg-canvas/70 p-1"
            >
              {(
                [
                  { value: "invoices", label: "Invoices" },
                  { value: "payments", label: "Payments" },
                ] as const
              ).map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={view === option.value}
                  onClick={() => changeView(option.value)}
                  className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    view === option.value
                      ? "bg-navy-700 text-white"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {view === "invoices" && (
              <FilterDropdown
                label={
                  statusOptions.find((o) => o.value === statusFilter)?.label ??
                  "Status"
                }
                icon={<ListFilter />}
                options={statusOptions}
                selected={statusFilter}
                onSelectFilter={changeFilter(setStatusFilter)}
              />
            )}
            <FilterDropdown
              label={
                methodOptions.find((o) => o.value === methodFilter)?.label ??
                "Method"
              }
              icon={<CreditCard />}
              options={methodOptions}
              selected={methodFilter}
              onSelectFilter={changeFilter(setMethodFilter)}
            />
            <FilterDropdown
              label={
                customerOptions.find((o) => o.value === customerFilter)
                  ?.label ?? "All customers"
              }
              icon={<User />}
              options={customerOptions}
              selected={customerFilter}
              onSelectFilter={changeFilter(setCustomerFilter)}
              searchable
              searchPlaceholder="Search customers…"
            />
            {view === "invoices" && (
              <FilterDropdown
                label={
                  typeOptions.find((o) => o.value === typeFilter)?.label ??
                  "All sales"
                }
                icon={<Tag />}
                options={typeOptions}
                selected={typeFilter}
                onSelectFilter={changeFilter(setTypeFilter)}
              />
            )}
            <FilterDropdown
              label={
                dateOptions.find((o) => o.value === dateFilter)?.label ??
                "Any date"
              }
              icon={<CalendarDays />}
              options={dateOptions}
              selected={dateFilter}
              onSelectFilter={changeFilter(setDateFilter)}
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
        {view === "payments" ? (
          <PaymentTable
            refreshKey={refreshKey}
            methodFilter={methodFilter}
            customerFilter={customerFilter}
            dateFilter={dateFilter}
            onEdit={setEditingSale}
          />
        ) : (
          <SaleTable
            refreshKey={refreshKey}
            statusFilter={statusFilter}
            methodFilter={methodFilter}
            customerFilter={customerFilter}
            typeFilter={typeFilter}
            dateFilter={dateFilter}
            onOrderChange={triggerRefresh}
            onEdit={setEditingSale}
          />
        )}
      </AnimatedCard>
    </div>
  );
}
