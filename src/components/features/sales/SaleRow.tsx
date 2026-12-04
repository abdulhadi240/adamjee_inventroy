"use client";

import { notify, confirmDialog } from "@/components/ui/Dialog";
import { useTransition } from "react";
import { motion } from "motion/react";
import { Package, Pencil, Trash2 } from "lucide-react";
import { deleteSale } from "@/lib/actions/sales";
import { formatCurrency, formatDate } from "@/lib/utils/formatters";
import { amountOwed, amountReceived } from "@/lib/utils/sales";
import { Sale } from "@/lib/types";

interface SaleRowProps {
  sale: Sale;
  index?: number;
  onOrderChange: () => void;
  onViewItems: () => void;
  /** Opens the sale in the sale form, where everything about it can be changed. */
  onEdit: () => void;
}

const iconBtn =
  "grid size-8 cursor-pointer place-items-center rounded-full text-muted transition-all duration-200 disabled:pointer-events-none disabled:opacity-30";

export function PaymentBadge({ status }: { status: string }) {
  const tone =
    status === "Paid"
      ? {
          pill: "bg-emerald-50 text-emerald-700 ring-emerald-100",
          dot: "bg-emerald-500",
        }
      : status === "Partial"
        ? { pill: "bg-navy-50 text-navy-700 ring-navy-100", dot: "bg-navy-500" }
        : {
            pill: "bg-amber-50 text-amber-700 ring-amber-100",
            dot: "bg-amber-500",
          };
  return (
    <span className={`badge ring-1 ${tone.pill}`}>
      <span className={`size-1.5 rounded-full ${tone.dot}`} />
      {status}
    </span>
  );
}

export default function SaleRow({
  sale,
  index = 0,
  onOrderChange,
  onViewItems,
  onEdit,
}: SaleRowProps) {
  const [isPending, startTransition] = useTransition();

  const status = sale.payment_status || "Paid";
  const owed = amountOwed(sale);
  // Shown one by one when the sale was not simply paid in a single go
  const allPayments = [...(sale.payments ?? [])].sort(
    (a, b) => a.paid_on.localeCompare(b.paid_on) || a.id - b.id,
  );
  /** "Cash", or "Bank Transfer · Meezan Bank" when a bank was recorded. */
  const methodLabel = (payment: (typeof allPayments)[number]) => {
    const method = payment.payment_method || sale.payment_method || "Cash";
    return payment.bank_name ? `${method} · ${payment.bank_name}` : method;
  };

  // What came in by each method (and bank), in the order first received
  const methodTotals: { label: string; amount: number }[] = [];
  for (const payment of allPayments) {
    const label = methodLabel(payment);
    const entry = methodTotals.find((m) => m.label === label);
    if (entry) entry.amount += Number(payment.amount);
    else methodTotals.push({ label, amount: Number(payment.amount) });
  }

  const instalments =
    allPayments.length > 1 || (allPayments.length === 1 && owed > 0)
      ? allPayments
      : [];

  const handleDelete = async () => {
    const ok = await confirmDialog(
      "Delete this sale? Stock will be restored.",
      {
        confirmLabel: "Delete",
        danger: true,
      },
    );
    if (!ok) return;

    startTransition(async () => {
      const result = await deleteSale(sale.id);
      if (result.success) {
        onOrderChange();
      } else {
        notify(result.message);
      }
    });
  };

  const itemCount = sale.items.reduce((n, i) => n + i.quantity, 0);

  return (
    <motion.tr
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: isPending ? 0.5 : 1, y: 0 }}
      transition={{
        duration: 0.35,
        delay: index * 0.035,
        ease: [0.16, 1, 0.3, 1],
      }}
    >
      <td className="hidden font-mono text-xs font-semibold text-navy-700 md:table-cell">
        {sale.invoice_code}
      </td>
      <td className="font-medium">
        {sale.customer?.name ?? <span className="text-muted">Walk-in</span>}
      </td>
      <td className="hidden text-muted md:table-cell">
        {formatDate(sale.sale_date)}
      </td>

      <td>
        <button
          onClick={onViewItems}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-navy-50 px-2.5 py-1 text-xs font-semibold text-navy-700 transition-colors hover:bg-navy-100"
        >
          <Package className="size-3.5" />
          {itemCount} {itemCount === 1 ? "item" : "items"}
        </button>
      </td>

      <td className="text-right tabular-nums">
        <p className="font-semibold">{formatCurrency(sale.total_amount)}</p>
        {/* Part of the total paid with an item handed over by the customer */}
        {Number(sale.trade_in_total) > 0 && (
          <p className="whitespace-nowrap text-[11px] font-medium text-emerald-700">
            Replacement − {formatCurrency(sale.trade_in_total)}
          </p>
        )}
        {(Number(sale.trade_in_total) > 0 || owed > 0) &&
          instalments.length === 0 && (
            <p className="whitespace-nowrap text-[11px] text-muted">
              Received {formatCurrency(amountReceived(sale))}
            </p>
          )}
        {/* Each payment on its own line when the money came in instalments */}
        {instalments.map((payment) => (
          <p
            key={payment.id}
            className="whitespace-nowrap text-[11px] text-muted"
          >
            {formatDate(payment.paid_on)} · {methodLabel(payment)} ·{" "}
            <span className="font-medium text-ink">
              {formatCurrency(payment.amount)}
            </span>
          </p>
        ))}
        {owed > 0 && (
          <p className="whitespace-nowrap text-[11px] font-semibold text-amber-700">
            Owed {formatCurrency(owed)}
          </p>
        )}
      </td>

      <td className="hidden text-muted lg:table-cell">
        {methodTotals.length > 1 ? (
          // Paid more than one way: how much came in by each
          <div className="flex flex-col gap-0.5">
            {methodTotals.map((entry) => (
              <p key={entry.label} className="whitespace-nowrap text-xs">
                {entry.label}{" "}
                <span className="font-semibold tabular-nums text-ink">
                  {formatCurrency(entry.amount)}
                </span>
              </p>
            ))}
          </div>
        ) : (
          (methodTotals[0]?.label ?? sale.payment_method)
        )}
      </td>

      <td>
        <PaymentBadge status={status} />
      </td>

      <td>
        <div className="flex justify-end gap-1">
          <button
            type="button"
            onClick={onEdit}
            disabled={isPending}
            aria-label="Edit"
            title="Edit items, prices and payment"
            className={`${iconBtn} hover:bg-navy-50 hover:text-navy-700`}
          >
            <Pencil className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={isPending}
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
}
