"use server";

import { createClientServer } from "@/lib/supabase/server";
import { ReportData } from "@/lib/types";
import { getAuthUser } from "@/lib/supabase/auth";

export async function getReportData(
  startDate: string,
  endDate: string
): Promise<ReportData | null> {
  const supabase = await createClientServer();
  const user = await getAuthUser(supabase);
  if (!user) return null;

  const formattedEndDate = new Date(endDate);
  formattedEndDate.setHours(23, 59, 59, 999);

  const { data, error } = await supabase.rpc("get_financial_report_data", {
    p_user_id: user.id,
    p_start_date: startDate,
    p_end_date: formattedEndDate.toISOString(),
  });

  if (error) {
    console.error("Error fetching report data (RPC):", error.message);
    return null;
  }

  const report = data as ReportData;

  // Running costs paid in the same period come off the gross profit
  const { data: expenses, error: expensesError } = await supabase
    .from("expenses")
    .select("amount")
    .gte("expense_date", startDate.slice(0, 10))
    .lte("expense_date", endDate.slice(0, 10));

  if (expensesError) {
    console.error("Error fetching expenses for report:", expensesError.message);
  }

  const totalExpenses = (expenses ?? []).reduce(
    (sum, row) => sum + Number(row.amount),
    0
  );

  return {
    ...report,
    summary: {
      ...report.summary,
      totalExpenses,
      netProfit: Number(report.summary.grossProfit) - totalExpenses,
    },
  };
}
