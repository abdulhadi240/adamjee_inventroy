"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import {
  Banknote,
  CalendarClock,
  ChevronDown,
  HandCoins,
  Phone,
  ReceiptText,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import DatePicker from "@/components/ui/DatePicker";
import { notify } from "@/components/ui/Dialog";
import LabeledInput from "@/components/ui/LabeledInput";
import Modal from "@/components/ui/Modal";
import SelectMenu from "@/components/ui/SelectMenu";
import {
  AnimatedCard,
  EmptyState,
  PageHeader,
  Stagger,
  StatTile,
} from "@/components/ui/motion";
import { getBankAccounts } from "@/lib/actions/banks";
import { getDebtSales, receiveDebtPayment } from "@/lib/actions/debts";
import { PAYMENT_METHODS } from "@/lib/constants";
import {
  formatCurrency,
  formatDate,
  formatDisplayPhoneNumber,
} from "@/lib/utils/formatters";
import {
  amountDue,
  amountOwed,
  amountReceived,
  toDayString,
} from "@/lib/utils/sales";
import { DebtSale } from "@/lib/types";

/** Everything one customer owes, across their unpaid sales. */
type DebtGroup = {
  key: string;
  name: string;
  phone: number | string | null;
  sales: DebtSale[];
  owed: number;
  oldest: string;
};

const WALK_IN = "walk-in";

/** Whole days between a sale's date and today. */
function daysSince(date: string): number {
  const then = new Date(date);
  if (isNaN(then.getTime())) return 0;
  return Math.max(Math.floor((Date.now() - then.getTime()) / 86_400_000), 0);
}

/** The "Receive payment" popup for one sale. */
function ReceivePaymentModal({
  sale,
  banks,
  onClose,
  onSaved,
}: {
  sale: DebtSale | null;
  banks: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const owed = sale ? amountOwed(sale) : 0;
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(toDayString(new Date()));
  const [method, setMethod] = useState(PAYMENT_METHODS[0].value);
  const [bank, setBank] = useState("");
  const [isSaving, startSaving] = useTransition();

  // Start from the usual case: the whole balance, received today
  const saleId = sale?.id ?? null;
  useEffect(() => {
    if (saleId === null) return;
    setAmount(String(owed));
    setDate(toDayString(new Date()));
    setMethod(PAYMENT_METHODS[0].value);
    setBank("");
    // Only when a different sale is opened
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saleId]);

  const value = Number(amount);
  const valid =
    amount.trim() !== "" &&
    Number.isFinite(value) &&
    value > 0 &&
    value <= owed;
  const left = owed - (Number.isFinite(value) ? value : 0);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sale || !valid || isSaving) return;
    startSaving(async () => {
      const result = await receiveDebtPayment({
        sale_id: sale.id,
        amount: value,
        paid_on: date,
        method,
        bank,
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
      isOpen={sale !== null}
      onClose={onClose}
      title="Receive payment"
      description={
        sale
          ? `${sale.customer?.name ?? "Walk-in customer"} · ${
              sale.invoice_code
            } · ${formatCurrency(owed)} owed`
          : undefined
      }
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
          <Button
            type="submit"
            form="debt-payment-form"
            disabled={!valid || isSaving}
          >
            {isSaving ? "Saving…" : "Record payment"}
          </Button>
        </>
      }
    >
      <form
        id="debt-payment-form"
        onSubmit={submit}
        className="flex flex-col gap-4"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <LabeledInput
            id="debt_amount"
            label="Amount received (Rs)"
            type="number"
            inputMode="decimal"
            min={0}
            max={owed}
            step="any"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            onWheel={(e) => e.currentTarget.blur()}
            autoFocus
            required
          />
          <DatePicker
            label="Received on"
            value={date}
            onChange={setDate}
            required
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectMenu
            id="debt_method"
            label="Paid by"
            value={method}
            onChange={setMethod}
            options={PAYMENT_METHODS}
          />
          {method !== "Cash" && (
            <SelectMenu
              id="debt_bank"
              label="Bank account (optional)"
              placeholder={
                banks.length > 0 ? "Choose a bank…" : "Add banks in Settings"
              }
              value={bank}
              onChange={setBank}
              options={banks.map((name) => ({ value: name, label: name }))}
              disabled={banks.length === 0}
              searchable={banks.length > 8}
            />
          )}
        </div>
        <p
          className={`text-xs ${
            value > owed ? "font-medium text-rose-600" : "text-muted"
          }`}
        >
          {value > owed
            ? `That is more than the ${formatCurrency(owed)} owed on this sale.`
            : left > 0
              ? `${formatCurrency(left)} will still be owed after this payment.`
              : "This clears the sale; it will be marked Paid."}
        </p>
      </form>
    </Modal>
  );
}

export default function DebtClient() {
  const [sales, setSales] = useState<DebtSale[]>([]);
  const [banks, setBanks] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set());
  const [receiving, setReceiving] = useState<DebtSale | null>(null);

  const searchParams = useSearchParams();
  const searchQuery = (searchParams.get("search") || "").trim().toLowerCase();

  useEffect(() => {
    let stale = false;
    Promise.all([getDebtSales(), getBankAccounts()])
      .then(([debts, accounts]) => {
        if (stale) return;
        setSales(debts);
        setBanks(accounts.map((b) => b.name));
      })
      .catch((err) => console.error(err))
      .finally(() => {
        if (!stale) setLoading(false);
      });
    return () => {
      stale = true;
    };
  }, [refreshKey]);

  // One entry per customer, biggest balance first
  const groups = useMemo(() => {
    const byCustomer = new Map<string, DebtGroup>();
    for (const sale of sales) {
      const owed = amountOwed(sale);
      if (owed <= 0) continue;
      const key = sale.customer ? String(sale.customer.id) : WALK_IN;
      const group = byCustomer.get(key) ?? {
        key,
        name: sale.customer?.name ?? "Walk-in customers",
        phone: sale.customer?.contact_number ?? null,
        sales: [],
        owed: 0,
        oldest: sale.sale_date,
      };
      group.sales.push(sale);
      group.owed += owed;
      if (sale.sale_date < group.oldest) group.oldest = sale.sale_date;
      byCustomer.set(key, group);
    }
    return [...byCustomer.values()].sort((a, b) => b.owed - a.owed);
  }, [sales]);

  const visible = searchQuery
    ? groups.filter(
        (g) =>
          g.name.toLowerCase().includes(searchQuery) ||
          g.sales.some((s) =>
            s.invoice_code.toLowerCase().includes(searchQuery),
          ),
      )
    : groups;

  const totalOwed = groups.reduce((sum, g) => sum + g.owed, 0);
  const invoiceCount = groups.reduce((sum, g) => sum + g.sales.length, 0);
  const oldest = groups.reduce<string | null>(
    (min, g) => (min === null || g.oldest < min ? g.oldest : min),
    null,
  );

  const toggle = (key: string) =>
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Debts"
        description="Money customers still owe you, and a quick way to record it when they pay."
      />

      <Stagger className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          featured
          label="Total debt"
          value={totalOwed}
          format="currency"
          icon={HandCoins}
          hint="Owed across all customers"
        />
        <StatTile
          label="Customers"
          value={groups.length}
          icon={Users}
          tone="navy"
          hint="With a balance to pay"
        />
        <StatTile
          label="Unpaid invoices"
          value={invoiceCount}
          icon={ReceiptText}
          tone="amber"
          hint="Not yet paid in full"
        />
        <StatTile
          label="Oldest debt"
          value={oldest ? `${daysSince(oldest)} days` : "—"}
          icon={CalendarClock}
          tone="red"
          hint={oldest ? `Since ${formatDate(oldest)}` : "Nothing is owed"}
        />
      </Stagger>

      {loading ? (
        <AnimatedCard>
          <div className="flex flex-col gap-2">
            <div className="skeleton h-12" />
            <div className="skeleton h-12" />
            <div className="skeleton h-12" />
          </div>
        </AnimatedCard>
      ) : visible.length === 0 ? (
        <AnimatedCard flush>
          <EmptyState
            icon={HandCoins}
            title={searchQuery ? "No matching debts" : "Nothing is owed"}
            description={
              searchQuery
                ? "No customer or invoice with a balance matches the search."
                : "Sales saved as Debt or part-paid will appear here until they are paid."
            }
          />
        </AnimatedCard>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {visible.map((group) => {
            const open = openGroups.has(group.key);
            return (
              <li
                key={group.key}
                className="overflow-hidden rounded-2xl border border-line bg-white"
              >
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => toggle(group.key)}
                  className="flex w-full cursor-pointer items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-canvas/50"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-navy-50 text-sm font-semibold uppercase text-navy-700">
                    {group.name.charAt(0)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">
                      {group.name}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted">
                      {group.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="size-3" />
                          {formatDisplayPhoneNumber(group.phone)}
                        </span>
                      )}
                      <span>
                        {group.sales.length}{" "}
                        {group.sales.length === 1 ? "invoice" : "invoices"}
                      </span>
                      <span>Oldest {daysSince(group.oldest)} days ago</span>
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-base font-semibold tabular-nums text-amber-700">
                      {formatCurrency(group.owed)}
                    </span>
                    <span className="block text-[11px] text-muted">owed</span>
                  </span>
                  <ChevronDown
                    className={`size-4 shrink-0 text-muted transition-transform ${
                      open ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {open && (
                  <div className="overflow-x-auto border-t border-line bg-canvas/40">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Invoice</th>
                          <th>Date</th>
                          <th className="hidden text-right md:table-cell">
                            Sale amount
                          </th>
                          <th className="hidden text-right md:table-cell">
                            Received
                          </th>
                          <th className="text-right">Owed</th>
                          <th className="text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.sales.map((sale) => (
                          <tr key={sale.id}>
                            <td className="font-mono text-xs font-semibold text-navy-700">
                              {sale.invoice_code}
                            </td>
                            <td className="whitespace-nowrap text-muted">
                              {formatDate(sale.sale_date)}
                            </td>
                            <td className="hidden text-right tabular-nums text-muted md:table-cell">
                              {formatCurrency(amountDue(sale))}
                            </td>
                            <td className="hidden text-right tabular-nums md:table-cell">
                              <p>{formatCurrency(amountReceived(sale))}</p>
                              {[...(sale.payments ?? [])]
                                .sort((a, b) =>
                                  a.paid_on.localeCompare(b.paid_on),
                                )
                                .map((payment) => (
                                  <p
                                    key={payment.id}
                                    className="whitespace-nowrap text-[11px] text-muted"
                                  >
                                    {formatDate(payment.paid_on)} ·{" "}
                                    {formatCurrency(payment.amount)}
                                  </p>
                                ))}
                            </td>
                            <td className="text-right font-semibold tabular-nums text-amber-700">
                              {formatCurrency(amountOwed(sale))}
                            </td>
                            <td>
                              <div className="flex justify-end">
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() => setReceiving(sale)}
                                >
                                  <Banknote className="size-3.5" />
                                  Receive
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <ReceivePaymentModal
        sale={receiving}
        banks={banks}
        onClose={() => setReceiving(null)}
        onSaved={() => setRefreshKey((key) => key + 1)}
      />
    </div>
  );
}
