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

/**
 * First day of a date-filter preset ("today", "last_7_days", ...), as a Date
 * at local midnight. Worked out in the browser so "today" means the shop's
 * own day, not the server's. Null for no filter.
 */
export function dateRangeStart(preset: string | null): Date | null {
  if (!preset) return null;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (preset === "last_7_days") start.setDate(start.getDate() - 6);
  else if (preset === "last_30_days") start.setDate(start.getDate() - 29);
  else if (preset === "this_month") start.setDate(1);
  else if (preset !== "today") return null;
  return start;
}

/** A local date as YYYY-MM-DD. */
export function toDayString(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
