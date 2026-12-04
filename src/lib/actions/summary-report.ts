"use server";

import { createClientServer } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/auth";
import { getReportData } from "@/lib/actions/reports";
import { SummaryReport } from "@/lib/types";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Everything for the one-page report: what was sold, what money came in and
 * how, what it cost, what was spent, and what is left, for one period.
 */
export async function getSummaryReport(
  startDay: string,
  endDay: string
): Promise<SummaryReport | null> {
  if (!DAY.test(startDay) || !DAY.test(endDay)) return null;

  const supabase = await createClientServer();
  const user = await getAuthUser(supabase);
  if (!user) return null;

  const [report, salesResult, paymentsResult, expensesResult, owedResult] =
    await Promise.all([
      // Revenue, cost and profit, counted on the days payments came in
      getReportData(startDay, endDay),
      // Sale dates are stored as midnight UTC of the day picked in the form
      supabase
        .from("sales")
        .select("id, total_amount, trade_in_total, items:sales_items ( quantity )")
        .gte("sale_date", `${startDay}T00:00:00Z`)
        .lte("sale_date", `${endDay}T23:59:59Z`),
      supabase
        .from("sale_payments")
        .select("amount, payment_method, bank_name")
        .gte("paid_on", startDay)
        .lte("paid_on", endDay),
      supabase
        .from("expenses")
        .select("amount, category")
        .gte("expense_date", startDay)
        .lte("expense_date", endDay),
      // What customers still owe today, whenever the sale was made
      supabase
        .from("sales")
        .select("total_amount, trade_in_total, amount_paid")
        .neq("payment_status", "Paid"),
    ]);

  if (
    !report ||
    salesResult.error ||
    paymentsResult.error ||
    expensesResult.error ||
    owedResult.error
  ) {
    console.error(
      "Error building summary report:",
      salesResult.error?.message,
      paymentsResult.error?.message,
      expensesResult.error?.message,
      owedResult.error?.message
    );
    return null;
  }

  const sales = salesResult.data;
  const salesValue = sales.reduce((sum, s) => sum + Number(s.total_amount), 0);
  const replacementValue = sales.reduce(
    (sum, s) => sum + Number(s.trade_in_total ?? 0),
    0
  );
  const unitsSold = sales.reduce(
    (sum, s) => sum + s.items.reduce((n, i) => n + i.quantity, 0),
    0
  );

  // Money received, by method and then by bank account
  const methods = new Map<
    string,
    { total: number; banks: Map<string, number> }
  >();
  let paymentsTotal = 0;
  for (const payment of paymentsResult.data) {
    const amount = Number(payment.amount);
    const method = payment.payment_method || "Cash";
    const entry = methods.get(method) ?? { total: 0, banks: new Map() };
    entry.total += amount;
    if (payment.bank_name) {
      entry.banks.set(
        payment.bank_name,
        (entry.banks.get(payment.bank_name) ?? 0) + amount
      );
    }
    methods.set(method, entry);
    paymentsTotal += amount;
  }

  const categories = new Map<string, number>();
  for (const expense of expensesResult.data) {
    categories.set(
      expense.category,
      (categories.get(expense.category) ?? 0) + Number(expense.amount)
    );
  }
  const expensesTotal = [...categories.values()].reduce((a, b) => a + b, 0);

  const owedNow = owedResult.data.reduce(
    (sum, s) =>
      sum +
      Math.max(
        Number(s.total_amount ?? 0) -
          Number(s.trade_in_total ?? 0) -
          Number(s.amount_paid ?? 0),
        0
      ),
    0
  );

  const byAmount = <T extends { amount: number }>(a: T, b: T) =>
    b.amount - a.amount;

  return {
    startDay,
    endDay,
    sales: {
      count: sales.length,
      unitsSold,
      value: salesValue,
      replacementValue,
    },
    payments: {
      total: paymentsTotal,
      count: paymentsResult.data.length,
      byMethod: [...methods.entries()]
        .map(([method, entry]) => ({
          method,
          amount: entry.total,
          banks: [...entry.banks.entries()]
            .map(([name, amount]) => ({ name, amount }))
            .sort(byAmount),
        }))
        .sort(byAmount),
      owedNow,
    },
    profit: {
      revenue: Number(report.summary.totalRevenue),
      costOfGoods: Number(report.summary.totalCost),
      grossProfit: Number(report.summary.grossProfit),
      expenses: expensesTotal,
      netProfit: Number(report.summary.grossProfit) - expensesTotal,
    },
    expenses: {
      total: expensesTotal,
      count: expensesResult.data.length,
      byCategory: [...categories.entries()]
        .map(([category, amount]) => ({ category, amount }))
        .sort(byAmount),
    },
  };
}
