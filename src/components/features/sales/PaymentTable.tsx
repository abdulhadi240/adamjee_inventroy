"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import { Banknote, Eye, Pencil } from "lucide-react";
import { getPaginatedPayments } from "@/lib/actions/sales";
import Pagination, { PAGE_SIZE } from "@/components/ui/Pagination";
import { EmptyState } from "@/components/ui/motion";
import { usePagination } from "@/lib/hooks/use-pagination";
import SaleItemsModal from "@/components/features/sales/SaleItemsModal";
import { PaymentBadge } from "@/components/features/sales/SaleRow";
import { formatCurrency, formatDate } from "@/lib/utils/formatters";
import { amountDue, dateRangeStart, toDayString } from "@/lib/utils/sales";
import { Sale, SalePayment } from "@/lib/types";

interface PaymentTableProps {
  refreshKey?: number;
  methodFilter: string | null;
  customerFilter: string | null;
  dateFilter: string | null;
  /** Opens the payment's sale in the sale form for editing. */
  onEdit: (sale: Sale) => void;
}

const iconBtn =
  "grid size-8 cursor-pointer place-items-center rounded-full text-muted transition-all duration-200 hover:bg-navy-50 hover:text-navy-700";

/**
 * Where a payment sits among its sale's payments, and what was still owed
 * once it had come in.
 */
function placeInSale(payment: SalePayment) {
  const ordered = [...(payment.sale.payments ?? [])].sort(
    (a, b) => a.paid_on.localeCompare(b.paid_on) || a.id - b.id,
  );
  const index = ordered.findIndex((p) => p.id === payment.id);
  const receivedSoFar = ordered
    .slice(0, index + 1)
    .reduce((sum, p) => sum + Number(p.amount), 0);
  return {
    number: index + 1,
    count: ordered.length,
    owedAfter: Math.max(amountDue(payment.sale) - receivedSoFar, 0),
  };
}

/** One row per payment received, so each shows under the day it came in. */
export default function PaymentTable({
  refreshKey,
  methodFilter,
  customerFilter,
  dateFilter,
  onEdit,
}: PaymentTableProps) {
  const [payments, setPayments] = useState<SalePayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalPages, setTotalPages] = useState(1);
  const { currentPage, handlePageChange } = usePagination();
  const [viewingSale, setViewingSale] = useState<Sale | null>(null);

  const searchParams = useSearchParams();
  const searchQuery = searchParams.get("search") || "";

  useEffect(() => {
    // Ignore a slower, older request that lands after a newer one
    let stale = false;
    const fetchData = async () => {
      try {
        const start = dateRangeStart(dateFilter);
        const res = await getPaginatedPayments(
          currentPage,
          PAGE_SIZE,
          searchQuery,
          customerFilter,
          methodFilter,
          start ? toDayString(start) : null,
        );
        if (stale) return;
        setPayments(res.data as unknown as SalePayment[]);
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
    methodFilter,
    customerFilter,
    dateFilter,
    searchQuery,
  ]);

  const isFiltered = Boolean(
    methodFilter || customerFilter || dateFilter || searchQuery,
  );
  const pageTotal = payments.reduce((sum, p) => sum + Number(p.amount), 0);

  return (
    <>
      <SaleItemsModal sale={viewingSale} onClose={() => setViewingSale(null)} />
      <div className="overflow-x-auto border-t border-line">
        <table className="data-table">
          <thead>
            <tr>
              <th>Received on</th>
              <th className="hidden md:table-cell">Invoice</th>
              <th>Customer</th>
              <th className="text-right">Payment</th>
              <th className="hidden text-right md:table-cell">Sale total</th>
              <th className="hidden lg:table-cell">Method</th>
              <th>After this payment</th>
              <th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading &&
              payments.length === 0 &&
              [0, 1, 2, 3].map((i) => (
                <tr key={`sk-${i}`}>
                  <td colSpan={8}>
                    <div className="skeleton h-6" />
                  </td>
                </tr>
              ))}
            {payments.map((payment, index) => {
              const { number, count, owedAfter } = placeInSale(payment);
              const sale = payment.sale;
              return (
                <motion.tr
                  key={payment.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.35,
                    delay: index * 0.035,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                >
                  <td className="whitespace-nowrap font-medium">
                    {formatDate(payment.paid_on)}
                  </td>
                  <td className="hidden font-mono text-xs font-semibold text-navy-700 md:table-cell">
                    {sale.invoice_code}
                  </td>
                  <td>
                    {sale.customer?.name ?? (
                      <span className="text-muted">Walk-in</span>
                    )}
                  </td>
                  <td className="text-right tabular-nums">
                    <p className="font-semibold">
                      {formatCurrency(payment.amount)}
                    </p>
                    {count > 1 && (
                      <p className="whitespace-nowrap text-[11px] text-muted">
                        Payment {number} of {count}
                      </p>
                    )}
                  </td>
                  <td className="hidden text-right tabular-nums text-muted md:table-cell">
                    {formatCurrency(amountDue(sale))}
                  </td>
                  <td className="hidden text-muted lg:table-cell">
                    {payment.payment_method ?? sale.payment_method}
                    {payment.bank_name && (
                      <span className="block text-[11px]">
                        {payment.bank_name}
                      </span>
                    )}
                  </td>
                  <td>
                    {owedAfter > 0 ? (
                      <span className="whitespace-nowrap text-xs font-semibold tabular-nums text-amber-700">
                        {formatCurrency(owedAfter)} owed
                      </span>
                    ) : (
                      <PaymentBadge status="Paid" />
                    )}
                  </td>
                  <td>
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setViewingSale(sale)}
                        aria-label="View invoice"
                        title="View invoice"
                        className={iconBtn}
                      >
                        <Eye className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onEdit(sale)}
                        aria-label="Edit sale and payments"
                        title="Edit sale and payments"
                        className={iconBtn}
                      >
                        <Pencil className="size-3.5" />
                      </button>
                    </div>
                  </td>
                </motion.tr>
              );
            })}
          </tbody>
          {payments.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={3} className="text-xs font-semibold text-muted">
                  Received on this page
                </td>
                <td className="text-right font-semibold tabular-nums text-navy-800">
                  {formatCurrency(pageTotal)}
                </td>
                <td colSpan={4} />
              </tr>
            </tfoot>
          )}
        </table>
        {!loading && payments.length === 0 && (
          <EmptyState
            icon={Banknote}
            title={isFiltered ? "No matching payments" : "No payments yet"}
            description={
              isFiltered
                ? "No payments were received that match the current filters."
                : "Payments appear here on the day they are received."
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
