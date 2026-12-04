"use client";

import { motion } from "motion/react";
import { Package } from "lucide-react";
import Modal from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { formatCurrency, formatDate } from "@/lib/utils/formatters";
import { Sale } from "@/lib/types";
import { PaymentBadge } from "./SaleRow";
import { amountDue, amountOwed, amountReceived } from "@/lib/utils/sales";
import BundleContentsToggle from "@/components/features/bundles/BundleContents";

interface SaleItemsModalProps {
  sale: Sale | null;
  onClose: () => void;
}

export default function SaleItemsModal({ sale, onClose }: SaleItemsModalProps) {
  return (
    <Modal
      isOpen={!!sale}
      onClose={onClose}
      title={sale ? `Invoice ${sale.invoice_code}` : "Invoice"}
      description={
        sale
          ? `${sale.customer?.name ?? "Walk-in"} · ${formatDate(
              sale.sale_date,
            )} · ${sale.payment_method}`
          : undefined
      }
      footer={
        <Button type="button" variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      {sale && (
        <>
          <ul className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
            {sale.items.map((item, index) => (
              <motion.li
                key={index}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: index * 0.04 }}
                className="flex shrink-0 items-start gap-3 rounded-xl border border-line p-3"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-navy-50 text-navy-600">
                  <Package className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">
                    {item.product?.product_name ??
                      item.description ??
                      "Product not found"}
                  </p>
                  <p className="text-xs text-muted">
                    {item.quantity} × {formatCurrency(item.price_at_sale)}
                    {item.product?.product_category
                      ? ` · ${item.product.product_category}`
                      : ""}
                    {!item.product && item.description
                      ? ` · Third party${
                          item.third_party_name
                            ? `: ${item.third_party_name}`
                            : ""
                        }`
                      : ""}
                  </p>
                  <BundleContentsToggle
                    productId={item.product?.id}
                    className="mt-1"
                  />
                </div>
                <span className="text-sm font-semibold tabular-nums text-ink">
                  {formatCurrency(item.price_at_sale * item.quantity)}
                </span>
              </motion.li>
            ))}
          </ul>

          {/* Items the customer handed over as part payment */}
          {sale.trade_ins?.length > 0 && (
            <div>
              <p className="mb-1.5 text-xs font-semibold text-ink">
                Replacement received from customer
              </p>
              <ul className="divide-y divide-line rounded-xl border border-line">
                {sale.trade_ins.map((t, index) => (
                  <li
                    key={index}
                    className="flex items-center justify-between gap-3 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">
                        {t.product_name}
                      </p>
                      <p className="text-xs text-muted">
                        {t.quantity} × {formatCurrency(t.unit_value)}
                      </p>
                    </div>
                    <span className="text-sm font-semibold tabular-nums text-emerald-700">
                      − {formatCurrency(t.quantity * Number(t.unit_value))}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* When the money came in */}
          {(sale.payments?.length ?? 0) > 0 && (
            <div>
              <p className="mb-1.5 text-xs font-semibold text-ink">Payments</p>
              <ul className="divide-y divide-line rounded-xl border border-line">
                {[...sale.payments]
                  .sort((a, b) => a.paid_on.localeCompare(b.paid_on))
                  .map((payment) => (
                    <li
                      key={payment.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                    >
                      <span className="min-w-0 text-muted">
                        {formatDate(payment.paid_on)}
                        {payment.payment_method && (
                          <span className="text-xs">
                            {" · "}
                            {payment.payment_method}
                            {payment.bank_name ? ` (${payment.bank_name})` : ""}
                          </span>
                        )}
                      </span>
                      <span className="font-semibold tabular-nums text-ink">
                        {formatCurrency(payment.amount)}
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 rounded-xl bg-navy-50 px-4 py-3">
            <PaymentBadge status={sale.payment_status || "Paid"} />
            <div className="text-right">
              {Number(sale.trade_in_total) > 0 && (
                <p className="text-[11px] tabular-nums text-muted">
                  Sale total {formatCurrency(sale.total_amount)} · replacement −{" "}
                  {formatCurrency(sale.trade_in_total)}
                </p>
              )}
              <p className="text-[11px] text-muted">
                {Number(sale.trade_in_total) > 0 ? "Customer pays" : "Total"}
              </p>
              <p className="text-lg font-semibold tabular-nums text-navy-800">
                {formatCurrency(amountDue(sale))}
              </p>
              {amountOwed(sale) > 0 && (
                <p className="text-[11px] tabular-nums">
                  <span className="text-muted">
                    Received {formatCurrency(amountReceived(sale))} ·{" "}
                  </span>
                  <span className="font-semibold text-amber-700">
                    owed {formatCurrency(amountOwed(sale))}
                  </span>
                </p>
              )}
            </div>
          </div>
        </>
      )}
    </Modal>
  );
}
