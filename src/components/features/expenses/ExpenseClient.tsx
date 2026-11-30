"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import {
  CalendarDays,
  CalendarRange,
  Pencil,
  Plus,
  Receipt,
  Tag,
  Trash2,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import DatePicker from "@/components/ui/DatePicker";
import { confirmDialog, notify } from "@/components/ui/Dialog";
import FilterDropdown, { DropdownOption } from "@/components/ui/FilterDropdown";
import LabeledInput from "@/components/ui/LabeledInput";
import Modal from "@/components/ui/Modal";
import Pagination, { PAGE_SIZE } from "@/components/ui/Pagination";
import SelectMenu from "@/components/ui/SelectMenu";
import {
  AnimatedCard,
  CardHeader,
  EmptyState,
  PageHeader,
  Stagger,
  StatTile,
} from "@/components/ui/motion";
import {
  deleteExpense,
  getExpenseCategories,
  getExpenseStats,
  getPaginatedExpenses,
  saveExpense,
} from "@/lib/actions/expenses";
import { DEFAULT_EXPENSE_CATEGORIES, PAYMENT_METHODS } from "@/lib/constants";
import { usePagination } from "@/lib/hooks/use-pagination";
import { formatCurrency, formatDate } from "@/lib/utils/formatters";
import { dateRangeStart, toDayString } from "@/lib/utils/sales";
import { Expense, ExpenseStats } from "@/lib/types";

const dateOptions: DropdownOption[] = [
  { label: "Any date", value: null },
  { label: "Today", value: "today" },
  { label: "Last 7 days", value: "last_7_days" },
  { label: "Last 30 days", value: "last_30_days" },
  { label: "This month", value: "this_month" },
];

const iconBtn =
  "grid size-8 cursor-pointer place-items-center rounded-full text-muted transition-all duration-200 disabled:pointer-events-none disabled:opacity-30";

const NEW_CATEGORY = "__new__";

/** The "Add expense" / "Edit expense" popup. */
function ExpenseFormModal({
  isOpen,
  expense,
  categories,
  onClose,
  onSaved,
}: {
  isOpen: boolean;
  /** The expense to edit; null adds a new one. */
  expense: Expense | null;
  categories: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [date, setDate] = useState(toDayString(new Date()));
  const [category, setCategory] = useState("");
  const [newCategory, setNewCategory] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState(PAYMENT_METHODS[0].value);
  const [isSaving, startSaving] = useTransition();

  // Fill the form in each time it opens
  useEffect(() => {
    if (!isOpen) return;
    setDate(expense?.expense_date ?? toDayString(new Date()));
    setCategory(expense?.category ?? "");
    setNewCategory("");
    setDescription(expense?.description ?? "");
    setAmount(expense ? String(Number(expense.amount)) : "");
    setMethod(expense?.payment_method || PAYMENT_METHODS[0].value);
  }, [isOpen, expense]);

  const categoryOptions = useMemo(() => {
    const names = [...categories];
    // Keep an edited expense's category selectable even if it is unusual
    if (expense?.category && !names.includes(expense.category)) {
      names.push(expense.category);
    }
    return [
      ...names.map((name) => ({ value: name, label: name })),
      { value: NEW_CATEGORY, label: "+ New category…" },
    ];
  }, [categories, expense]);

  const chosenCategory =
    category === NEW_CATEGORY ? newCategory.trim() : category;
  const amountValue = Number(amount);
  const valid =
    chosenCategory !== "" &&
    amount.trim() !== "" &&
    Number.isFinite(amountValue) &&
    amountValue > 0;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || isSaving) return;
    startSaving(async () => {
      const result = await saveExpense({
        id: expense?.id,
        expense_date: date,
        category: chosenCategory,
        description,
        amount: amountValue,
        payment_method: method,
      });
      if (result.success) {
        onSaved();
        onClose();
      } else {
        notify(result.message);
      }
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={expense ? "Edit expense" : "Add expense"}
      description="A running cost of the shop, such as rent, salaries or transport."
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={isSaving}
          >
            Cancel
          </Button>
          <Button type="submit" form="expense-form" disabled={!valid || isSaving}>
            {isSaving ? "Saving…" : expense ? "Save changes" : "Add expense"}
          </Button>
        </>
      }
    >
      <form id="expense-form" onSubmit={submit} className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <LabeledInput
            id="expense_amount"
            label="Amount (Rs)"
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            placeholder="e.g., 5000"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            onWheel={(e) => e.currentTarget.blur()}
            autoFocus
            required
          />
          <DatePicker label="Date" value={date} onChange={setDate} required />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <SelectMenu
            id="expense_category"
            label="Category"
            placeholder="Choose a category…"
            value={category}
            onChange={setCategory}
            options={categoryOptions}
            searchable={categoryOptions.length > 8}
          />
          <SelectMenu
            id="expense_method"
            label="Paid by"
            value={method}
            onChange={setMethod}
            options={PAYMENT_METHODS}
          />
        </div>

        {category === NEW_CATEGORY && (
          <LabeledInput
            id="expense_new_category"
            label="New category name"
            placeholder="e.g., Shop maintenance"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
          />
        )}

        <LabeledInput
          id="expense_description"
          label="Description (optional)"
          placeholder="e.g., November rent"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </form>
    </Modal>
  );
}

export default function ExpenseClient() {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalPages, setTotalPages] = useState(1);
  const [stats, setStats] = useState<ExpenseStats | null>(null);
  const [categories, setCategories] = useState<string[]>(
    DEFAULT_EXPENSE_CATEGORIES
  );
  const [refreshKey, setRefreshKey] = useState(0);

  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [dateFilter, setDateFilter] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [isDeleting, startDeleting] = useTransition();

  const { currentPage, handlePageChange, resetPage } = usePagination();
  const searchParams = useSearchParams();
  const searchQuery = searchParams.get("search") || "";

  const refresh = () => setRefreshKey((key) => key + 1);

  // The list
  useEffect(() => {
    // Ignore a slower, older request that lands after a newer one
    let stale = false;
    const start = dateRangeStart(dateFilter);
    getPaginatedExpenses(
      currentPage,
      PAGE_SIZE,
      categoryFilter,
      start ? toDayString(start) : null,
      searchQuery
    )
      .then((res) => {
        if (stale) return;
        setExpenses(res.data);
        setTotalPages(Math.ceil(res.total / PAGE_SIZE));
      })
      .catch((err) => console.error(err))
      .finally(() => {
        if (!stale) setLoading(false);
      });
    return () => {
      stale = true;
    };
  }, [currentPage, categoryFilter, dateFilter, searchQuery, refreshKey]);

  // The tiles and the category list, on the shop's own clock
  useEffect(() => {
    let stale = false;
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    Promise.all([
      getExpenseStats(toDayString(now), toDayString(monthStart)),
      getExpenseCategories(),
    ])
      .then(([nextStats, nextCategories]) => {
        if (stale) return;
        setStats(nextStats);
        setCategories(nextCategories);
      })
      .catch((err) => console.error(err));
    return () => {
      stale = true;
    };
  }, [refreshKey]);

  const categoryOptions = useMemo<DropdownOption[]>(
    () => [
      { label: "All categories", value: null },
      ...categories.map((name) => ({ label: name, value: name })),
    ],
    [categories]
  );

  // Any filter change starts the list again from page 1
  const changeFilter =
    (setFilter: (value: string | null) => void) => (value: string | null) => {
      setFilter(value);
      resetPage();
    };

  const hasActiveFilters = Boolean(categoryFilter || dateFilter);
  const isFiltered = hasActiveFilters || Boolean(searchQuery);
  const pageTotal = expenses.reduce((sum, e) => sum + Number(e.amount), 0);

  const openAdd = () => {
    setEditing(null);
    setShowForm(true);
  };

  const openEdit = (expense: Expense) => {
    setEditing(expense);
    setShowForm(true);
  };

  const handleDelete = async (expense: Expense) => {
    const ok = await confirmDialog(
      `Delete this ${expense.category.toLowerCase()} expense of ${formatCurrency(
        expense.amount
      )}?`,
      { confirmLabel: "Delete", danger: true }
    );
    if (!ok) return;
    startDeleting(async () => {
      const result = await deleteExpense(expense.id);
      if (result.success) refresh();
      else notify(result.message);
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Expenses"
        description="Running costs of the shop: rent, salaries, bills, transport and the like."
        actions={
          <Button onClick={openAdd}>
            <Plus className="size-4" strokeWidth={2.5} />
            Add expense
          </Button>
        }
      />

      <Stagger className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Today"
          value={stats?.today ?? 0}
          format="currency"
          icon={CalendarDays}
          tone="amber"
          hint="Spent today"
        />
        <StatTile
          label="This month"
          value={stats?.thisMonth ?? 0}
          format="currency"
          icon={CalendarRange}
          tone="red"
          hint="Since the 1st"
        />
        <StatTile
          label="All time"
          value={stats?.allTime ?? 0}
          format="currency"
          icon={Wallet}
          tone="navy"
          hint="Every expense recorded"
        />
        <StatTile
          label="Entries"
          value={stats?.count ?? 0}
          icon={Receipt}
          tone="violet"
          hint="Expenses recorded"
        />
      </Stagger>

      <AnimatedCard flush className="overflow-hidden">
        <div className="flex flex-col gap-3 p-5 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <CardHeader
            title="All expenses"
            subtitle="Newest first. Expenses come off profit on the Reports page."
            className="mb-0"
          />
          <div className="flex flex-wrap items-center gap-2 sm:justify-end">
            <FilterDropdown
              label={categoryFilter ?? "Category"}
              icon={<Tag />}
              options={categoryOptions}
              selected={categoryFilter}
              onSelectFilter={changeFilter(setCategoryFilter)}
              searchable={categoryOptions.length > 8}
              searchPlaceholder="Search categories…"
            />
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
                onClick={() => {
                  setCategoryFilter(null);
                  setDateFilter(null);
                  resetPage();
                }}
                className="cursor-pointer px-2 text-sm font-semibold text-navy-600 transition-colors hover:text-navy-800 hover:underline"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto border-t border-line">
          <table className="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Category</th>
                <th className="hidden md:table-cell">Description</th>
                <th className="hidden lg:table-cell">Paid by</th>
                <th className="text-right">Amount</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading &&
                expenses.length === 0 &&
                [0, 1, 2, 3].map((i) => (
                  <tr key={`sk-${i}`}>
                    <td colSpan={6}>
                      <div className="skeleton h-6" />
                    </td>
                  </tr>
                ))}
              {expenses.map((expense, index) => (
                <motion.tr
                  key={expense.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.35,
                    delay: index * 0.035,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                >
                  <td className="whitespace-nowrap text-muted">
                    {formatDate(expense.expense_date)}
                  </td>
                  <td>
                    <span className="badge bg-navy-50 text-navy-700 ring-1 ring-navy-100">
                      {expense.category}
                    </span>
                    {expense.description && (
                      <p className="mt-1 max-w-56 truncate text-xs text-muted md:hidden">
                        {expense.description}
                      </p>
                    )}
                  </td>
                  <td className="hidden max-w-72 text-muted md:table-cell">
                    <span className="line-clamp-1">
                      {expense.description || "—"}
                    </span>
                  </td>
                  <td className="hidden text-muted lg:table-cell">
                    {expense.payment_method || "—"}
                  </td>
                  <td className="text-right font-semibold tabular-nums">
                    {formatCurrency(expense.amount)}
                  </td>
                  <td>
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(expense)}
                        disabled={isDeleting}
                        aria-label="Edit"
                        title="Edit"
                        className={`${iconBtn} hover:bg-navy-50 hover:text-navy-700`}
                      >
                        <Pencil className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(expense)}
                        disabled={isDeleting}
                        aria-label="Delete"
                        title="Delete"
                        className={`${iconBtn} hover:bg-rose-50 hover:text-rose-600`}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </td>
                </motion.tr>
              ))}
            </tbody>
            {expenses.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={4} className="text-xs font-semibold text-muted">
                    Total on this page
                  </td>
                  <td className="text-right font-semibold tabular-nums text-navy-800">
                    {formatCurrency(pageTotal)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
          {!loading && expenses.length === 0 && (
            <EmptyState
              icon={Wallet}
              title={isFiltered ? "No matching expenses" : "No expenses yet"}
              description={
                isFiltered
                  ? "No expenses match the current filters."
                  : "Add your first expense to start tracking what the shop costs to run."
              }
            />
          )}
        </div>
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          onPageChange={handlePageChange}
        />
      </AnimatedCard>

      <ExpenseFormModal
        isOpen={showForm}
        expense={editing}
        categories={categories}
        onClose={() => setShowForm(false)}
        onSaved={refresh}
      />
    </div>
  );
}
