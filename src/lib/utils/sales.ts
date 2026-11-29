import { Sale } from "@/lib/types";

type Payment = Pick<
  Sale,
  "total_amount" | "trade_in_total" | "amount_paid" | "payment_status"
>;

/** What the customer has to pay in money: the total minus any replacement. */
export function amountDue(sale: Payment): number {
  return Math.max(
    Number(sale.total_amount ?? 0) - Number(sale.trade_in_total ?? 0),
    0
  );
}

/** Money received so far. */
export function amountReceived(sale: Payment): number {
  const due = amountDue(sale);
  const status = sale.payment_status || "Paid";
  if (status === "Paid") return due;
  if (status === "Partial") return Math.min(Number(sale.amount_paid ?? 0), due);
  return 0;
}

/** What the customer still owes. */
export function amountOwed(sale: Payment): number {
  return amountDue(sale) - amountReceived(sale);
}
