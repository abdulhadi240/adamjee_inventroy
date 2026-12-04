"use client";

import { useEffect, useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import {
  ArrowUpRight,
  CalendarDays,
  CalendarRange,
  HandCoins,
  ListFilter,
  Pencil,
  Plus,
  ReceiptText,
  Trash2,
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
import { PaymentBadge } from "@/components/features/sales/SaleRow";
import { getBankAccounts } from "@/lib/actions/banks";
import {
  deletePayable,
  getPaginatedPayables,
  getPayableStats,
  getPayeeSuggestions,
  savePayable,
} from "@/lib/actions/payables";
import { PAYMENT_METHODS, PAYMENT_STATUSES } from "@/lib/constants";
import { usePagination } from "@/lib/hooks/use-pagination";
import { formatCurrency, formatDate } from "@/lib/utils/formatters";
import { dateRangeStart, toDayString } from "@/lib/utils/sales";
import { Payable, PayableStats } from "@/lib/types";

const statusOptions: DropdownOption[] = [
  { label: "All statuses", value: null },
  ...PAYMENT_STATUSES,
];

const dateOptions: DropdownOption[] = [
  { label: "Any date", value: null },
  { label: "Today", value: "today" },
  { label: "Last 7 days", value: "last_7_days" },
  { label: "Last 30 days", value: "last_30_days" },
  { label: "This month", value: "this_month" },
];

const iconBtn =
  "grid size-8 cursor-pointer place-items-center rounded-full text-muted transition-all duration-200 disabled:pointer-events-none disabled:opacity-30";

/** One payment in the form. The amount stays text while typed. */
type PaymentRow = {
  key: string;
  date: string;
  amount: string;
  method: string;
  bank: string;
};

let nextRowKey = 0;

const toAmount = (text: string): number => {
  const n = Number(text);
  return text.trim() !== "" && Number.isFinite(n) && n >= 0 ? n : 0;
};

/** The "Add payment" / "Edit payment" popup. */
function PayableFormModal({
  isOpen,
  payable,
  banks,
  payees,
  onClose,
  onSaved,
}: {
  isOpen: boolean;
  /** The entry to edit; null adds a new one. */
  payable: Payable | null;
  banks: string[];
  payees: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [payee, setPayee] = useState("");
  const [description, setDescription] = useState("");
  const [total, setTotal] = useState("");
  const [date, setDate] = useState(toDayString(new Date()));
  const [rows, setRows] = useState<PaymentRow[]>([]);
  const [isSaving, startSaving] = useTransition();

  // Fill the form in each time it opens
  useEffect(() => {
    if (!isOpen) return;
    setPayee(payable?.payee_name ?? "");
    setDescription(payable?.description ?? "");
    setTotal(payable ? String(Number(payable.total_amount)) : "");
    setDate(payable?.entry_date ?? toDayString(new Date()));
    setRows(
      [...(payable?.payments ?? [])]
        .sort((a, b) => a.paid_on.localeCompare(b.paid_on) || a.id - b.id)
        .map((p) => ({
          key: `row-${++nextRowKey}`,
          date: p.paid_on,
          amount: String(Number(p.amount)),
          method: p.payment_method || "Cash",
          bank: p.bank_name ?? "",
        }))
    );
  }, [isOpen, payable]);

  const totalValue = toAmount(total);
  const paid = rows.reduce((sum, row) => sum + toAmount(row.amount), 0);
  const balance = totalValue - paid;
  const overpaid = paid > totalValue;
  const status =
    totalValue > 0 && paid >= totalValue
      ? "Paid"
      : paid > 0
        ? "Partial"
        : "Debt";
  const valid = payee.trim() !== "" && totalValue > 0 && !overpaid;

  const updateRow = (key: string, patch: Partial<PaymentRow>) =>
    setRows((prev) =>
      prev.map((row) => (row.key === key ? { ...row, ...patch } : row))
    );

  const addRow = (amount: number, method = "Cash") =>
    setRows((prev) => [
      ...prev,
      {
        key: `row-${++nextRowKey}`,
        date: toDayString(new Date()),
        amount: amount > 0 ? String(amount) : "",
        method,
        bank: method === "Cash" ? "" : (banks[0] ?? ""),
      },
    ]);

  const bankOptions = (current: string) =>
    [...new Set([...banks, ...(current ? [current] : [])])].map((name) => ({
      value: name,
      label: name,
    }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || isSaving) return;
    startSaving(async () => {
      const result = await savePayable({
        id: payable?.id,
        payee_name: payee,
        description,
        total_amount: totalValue,
        entry_date: date,
        payments: rows.map((row) => ({
          amount: toAmount(row.amount),
          paid_on: row.date,
          method: row.method,
          bank: row.bank,
        })),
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
      size="lg"
      title={payable ? "Edit payment" : "Add payment"}
      description="Money you pay to someone: a supplier, a loan, anything you owe."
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
          <Button type="submit" form="payable-form" disabled={!valid || isSaving}>
            {isSaving ? "Saving…" : payable ? "Save changes" : "Add payment"}
          </Button>
        </>
      }
    >
      <form id="payable-form" onSubmit={submit} className="flex flex-col gap-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="payable_payee" className="field-label">
              Paid to
            </label>
            <input
              id="payable_payee"
              list="payable-payees"
              value={payee}
              onChange={(e) => setPayee(e.target.value)}
              placeholder="e.g., Hafeez Traders"
              autoFocus
              required
              className="field"
            />
            <datalist id="payable-payees">
              {payees.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </div>
          <LabeledInput
            id="payable_description"
            label="What for (optional)"
            placeholder="e.g., Stock bought on credit"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <LabeledInput
            id="payable_total"
            label="Total amount (Rs)"
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            placeholder="What you owe in all"
            value={total}
            onChange={(e) => setTotal(e.target.value)}
            onWheel={(e) => e.currentTarget.blur()}
            required
          />
          <DatePicker label="Date" value={date} onChange={setDate} required />
        </div>

        {/* What has been paid so far */}
        <div className="rounded-2xl border border-line bg-canvas/60 p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-ink">Paid so far</p>
            <span className="flex items-center gap-2">
              <span className="text-xs tabular-nums text-muted">
                {formatCurrency(paid)} of {formatCurrency(totalValue)}
              </span>
              <PaymentBadge status={status} />
            </span>
          </div>

          {rows.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {rows.map((row, index) => (
                <li
                  key={row.key}
                  className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white px-3 py-2"
                >
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-canvas text-[11px] font-bold tabular-nums text-muted">
                    {index + 1}
                  </span>
                  <div className="w-36">
                    <DatePicker
                      variant="compact"
                      aria-label={`Date of payment ${index + 1}`}
                      value={row.date}
                      onChange={(value) => updateRow(row.key, { date: value })}
                    />
                  </div>
                  <div className="relative w-32">
                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-muted">
                      Rs
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      aria-label={`Amount of payment ${index + 1}`}
                      value={row.amount}
                      onChange={(e) =>
                        updateRow(row.key, { amount: e.target.value })
                      }
                      onWheel={(e) => e.currentTarget.blur()}
                      className="field no-spinner rounded-lg py-1.5 pl-8 text-right text-[13px] tabular-nums"
                    />
                  </div>
                  <div className="w-36">
                    <SelectMenu
                      id={`payable-method-${row.key}`}
                      label={`Method of payment ${index + 1}`}
                      hideLabel
                      size="sm"
                      value={row.method}
                      onChange={(method) =>
                        updateRow(row.key, {
                          method,
                          bank:
                            method === "Cash"
                              ? ""
                              : row.bank || (banks[0] ?? ""),
                        })
                      }
                      options={PAYMENT_METHODS}
                    />
                  </div>
                  {row.method !== "Cash" && (
                    <div className="min-w-36 flex-1">
                      <SelectMenu
                        id={`payable-bank-${row.key}`}
                        label={`Bank account for payment ${index + 1}`}
                        hideLabel
                        size="sm"
                        placeholder={
                          banks.length > 0
                            ? "Bank account…"
                            : "Add banks in Settings"
                        }
                        value={row.bank}
                        onChange={(bank) => updateRow(row.key, { bank })}
                        options={bankOptions(row.bank)}
                        disabled={bankOptions(row.bank).length === 0}
                        searchable={banks.length > 8}
                      />
                    </div>
                  )}
                  <button
                    type="button"
                    aria-label={`Remove payment ${index + 1}`}
                    onClick={() =>
                      setRows((prev) => prev.filter((r) => r.key !== row.key))
                    }
                    className="ml-auto grid size-8 cursor-pointer place-items-center rounded-full text-muted transition-colors hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed border-line bg-white px-3 py-3 text-xs text-muted">
              Nothing paid yet, so this is saved as a debt you owe. Add a
              payment when you pay.
            </p>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={balance <= 0}
              title={balance <= 0 ? "Nothing is left to pay" : undefined}
              onClick={() => addRow(Math.max(balance, 0))}
            >
              <Plus className="size-3.5" />
              {rows.length === 0 ? "Pay in full" : "Add payment"}
            </Button>
            {rows.length === 0 && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={totalValue <= 0}
                onClick={() => {
                  const half = Math.ceil(totalValue / 2);
                  addRow(half, "Cash");
                  addRow(totalValue - half, "Bank Transfer");
                }}
              >
                Half cash, half transfer
              </Button>
            )}
            <p
              className={`ml-auto text-sm font-semibold tabular-nums ${
                overpaid
                  ? "text-rose-600"
                  : balance > 0
                    ? "text-amber-700"
                    : "text-emerald-700"
              }`}
            >
              {overpaid
                ? `${formatCurrency(paid - totalValue)} too much`
                : balance > 0
                  ? `${formatCurrency(balance)} still to pay`
                  : totalValue > 0
                    ? "Paid in full"
                    : ""}
            </p>
          </div>
          <p className="mt-2 text-xs text-muted">
            {overpaid
              ? "The payments add up to more than the total. Lower or remove one before saving."
              : "Use one line per payment. Each can have its own date, method and bank, so part can be cash and part bank transfer."}
          </p>
        </div>
      </form>
    </Modal>
  );
}

export default function PayablesClient() {
  const [payables, setPayables] = useState<Payable[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalPages, setTotalPages] = useState(1);
  const [stats, setStats] = useState<PayableStats | null>(null);
  const [banks, setBanks] = useState<string[]>([]);
  const [payees, setPayees] = useState<string[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);

  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [dateFilter, setDateFilter] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Payable | null>(null);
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
    getPaginatedPayables(
      currentPage,
      PAGE_SIZE,
      statusFilter,
      start ? toDayString(start) : null,
      searchQuery
    )
      .then((res) => {
        if (stale) return;
        setPayables(res.data);
        setTotalPages(Math.ceil(res.total / PAGE_SIZE));
      })
      .catch((err) => console.error(err))
      .finally(() => {
        if (!stale) setLoading(false);
      });
    return () => {
      stale = true;
    };
  }, [currentPage, statusFilter, dateFilter, searchQuery, refreshKey]);

  // The tiles and the pick-lists, on the shop's own clock
  useEffect(() => {
    let stale = false;
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    Promise.all([
      getPayableStats(toDayString(now), toDayString(monthStart)),
      getBankAccounts(),
      getPayeeSuggestions(),
    ])
      .then(([nextStats, accounts, names]) => {
        if (stale) return;
        setStats(nextStats);
        setBanks(accounts.map((b) => b.name));
        setPayees(names);
      })
      .catch((err) => console.error(err));
    return () => {
      stale = true;
    };
  }, [refreshKey]);

  // Any filter change starts the list again from page 1
  const changeFilter =
    (setFilter: (value: string | null) => void) => (value: string | null) => {
      setFilter(value);
      resetPage();
    };

  const hasActiveFilters = Boolean(statusFilter || dateFilter);
  const isFiltered = hasActiveFilters || Boolean(searchQuery);

  const openAdd = () => {
    setEditing(null);
    setShowForm(true);
  };

  const openEdit = (payable: Payable) => {
    setEditing(payable);
    setShowForm(true);
  };

  const handleDelete = async (payable: Payable) => {
    const ok = await confirmDialog(
      `Delete the ${formatCurrency(payable.total_amount)} payment to ${
        payable.payee_name
      }? Its payment history goes too.`,
      { confirmLabel: "Delete", danger: true }
    );
    if (!ok) return;
    startDeleting(async () => {
      const result = await deletePayable(payable.id);
      if (result.success) refresh();
      else notify(result.message);
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Payments"
        description="Money you pay out: to suppliers, on loans, or anything else you owe."
        actions={
          <Button onClick={openAdd}>
            <Plus className="size-4" strokeWidth={2.5} />
            Add payment
          </Button>
        }
      />

      <Stagger className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Paid today"
          value={stats?.paidToday ?? 0}
          format="currency"
          icon={CalendarDays}
          tone="amber"
          hint="Money paid out today"
        />
        <StatTile
          label="Paid this month"
          value={stats?.paidThisMonth ?? 0}
          format="currency"
          icon={CalendarRange}
          tone="navy"
          hint="Since the 1st"
        />
        <StatTile
          featured
          label="Still to pay"
          value={stats?.stillToPay ?? 0}
          format="currency"
          icon={HandCoins}
          hint="What you owe others"
        />
        <StatTile
          label="Unpaid entries"
          value={stats?.openCount ?? 0}
          icon={ReceiptText}
          tone="red"
          hint="Not yet paid in full"
        />
      </Stagger>

      <AnimatedCard flush className="overflow-hidden">
        <div className="flex flex-col gap-4 p-5 pb-4">
          <CardHeader
            title="All payments"
            subtitle="Newest first. Open one to add a payment or change it."
            className="mb-0"
          />
          <div className="flex flex-wrap items-center gap-2">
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
                  setStatusFilter(null);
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
                <th className="hidden md:table-cell">Date</th>
                <th>Paid to</th>
                <th className="text-right">Total</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading &&
                payables.length === 0 &&
                [0, 1, 2, 3].map((i) => (
                  <tr key={`sk-${i}`}>
                    <td colSpan={5}>
                      <div className="skeleton h-6" />
                    </td>
                  </tr>
                ))}
              {payables.map((payable, index) => {
                const owed = Math.max(
                  Number(payable.total_amount) -
                    Number(payable.amount_paid ?? 0),
                  0
                );
                const payments = [...(payable.payments ?? [])].sort(
                  (a, b) => a.paid_on.localeCompare(b.paid_on) || a.id - b.id
                );
                return (
                  <motion.tr
                    key={payable.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.35,
                      delay: index * 0.035,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                  >
                    <td className="hidden whitespace-nowrap text-muted md:table-cell">
                      {formatDate(payable.entry_date)}
                    </td>
                    <td>
                      <p className="flex items-center gap-1.5 font-medium">
                        <ArrowUpRight className="size-3.5 shrink-0 text-muted" />
                        {payable.payee_name}
                      </p>
                      {payable.description && (
                        <p className="mt-0.5 max-w-72 truncate text-xs text-muted">
                          {payable.description}
                        </p>
                      )}
                      <p className="mt-0.5 text-xs text-muted md:hidden">
                        {formatDate(payable.entry_date)}
                      </p>
                    </td>
                    <td className="text-right tabular-nums">
                      <p className="font-semibold">
                        {formatCurrency(payable.total_amount)}
                      </p>
                      {/* Each payment: when, how, how much */}
                      {payments.map((payment) => (
                        <p
                          key={payment.id}
                          className="whitespace-nowrap text-[11px] text-muted"
                        >
                          {formatDate(payment.paid_on)} ·{" "}
                          {payment.payment_method || "Cash"}
                          {payment.bank_name ? ` · ${payment.bank_name}` : ""}{" "}
                          ·{" "}
                          <span className="font-medium text-ink">
                            {formatCurrency(payment.amount)}
                          </span>
                        </p>
                      ))}
                      {owed > 0 && (
                        <p className="whitespace-nowrap text-[11px] font-semibold text-amber-700">
                          Still to pay {formatCurrency(owed)}
                        </p>
                      )}
                    </td>
                    <td>
                      <PaymentBadge status={payable.payment_status} />
                    </td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(payable)}
                          disabled={isDeleting}
                          aria-label="Edit"
                          title="Edit, or add a payment"
                          className={`${iconBtn} hover:bg-navy-50 hover:text-navy-700`}
                        >
                          <Pencil className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(payable)}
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
                );
              })}
            </tbody>
          </table>
          {!loading && payables.length === 0 && (
            <EmptyState
              icon={HandCoins}
              title={isFiltered ? "No matching payments" : "No payments yet"}
              description={
                isFiltered
                  ? "Nothing matches the current filters."
                  : "Add what you pay to suppliers and others, and what you still owe them."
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

      <PayableFormModal
        isOpen={showForm}
        payable={editing}
        banks={banks}
        payees={payees}
        onClose={() => setShowForm(false)}
        onSaved={refresh}
      />
    </div>
  );
}
