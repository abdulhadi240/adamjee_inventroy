"use server";

import { revalidatePath } from "next/cache";
import { createClientServer } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/auth";
import { FormState, Payable, PayableStats } from "@/lib/types";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Outgoing payments, newest first. */
export async function getPaginatedPayables(
  page: number,
  pageSize: number,
  /** "Paid", "Partial" or "Debt" */
  statusFilter?: string | null,
  /** Only entries dated on or after this day (YYYY-MM-DD). */
  fromDay?: string | null,
  searchQuery?: string
) {
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const supabase = await createClientServer();

  let query = supabase
    .from("payables")
    .select(
      `
      id, payee_name, description, total_amount, entry_date, amount_paid, payment_status,
      payments:payable_payments ( id, amount, paid_on, payment_method, bank_name )
    `,
      { count: "exact" }
    )
    .order("entry_date", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);

  if (statusFilter) query = query.eq("payment_status", statusFilter);
  if (fromDay) query = query.gte("entry_date", fromDay);
  if (searchQuery) {
    // Commas and brackets would break the filter list below
    const term = searchQuery.replace(/[,()]/g, " ").trim();
    if (term) {
      query = query.or(
        `payee_name.ilike.%${term}%,description.ilike.%${term}%`
      );
    }
  }

  const { data, error, count } = await query;
  if (error) throw error;

  return { data: data as unknown as Payable[], total: count ?? 0 };
}

/**
 * Totals for the stat tiles. The days are worked out in the browser, so
 * "today" and "this month" follow the shop's own clock.
 */
export async function getPayableStats(
  today: string,
  monthStart: string
): Promise<PayableStats> {
  const empty = { paidToday: 0, paidThisMonth: 0, stillToPay: 0, openCount: 0 };
  if (!DAY.test(today) || !DAY.test(monthStart)) return empty;

  const supabase = await createClientServer();
  const [payments, open] = await Promise.all([
    supabase
      .from("payable_payments")
      .select("amount, paid_on")
      .gte("paid_on", monthStart),
    supabase
      .from("payables")
      .select("total_amount, amount_paid")
      .neq("payment_status", "Paid"),
  ]);

  if (payments.error || open.error) {
    console.error(
      "Error fetching payment stats:",
      payments.error?.message,
      open.error?.message
    );
    return empty;
  }

  const stats = { ...empty, openCount: open.data.length };
  for (const row of payments.data) {
    const amount = Number(row.amount);
    stats.paidThisMonth += amount;
    if (row.paid_on === today) stats.paidToday += amount;
  }
  for (const row of open.data) {
    stats.stillToPay += Math.max(
      Number(row.total_amount) - Number(row.amount_paid ?? 0),
      0
    );
  }
  return stats;
}

/** Names paid before, plus suppliers, to suggest in the "Paid to" field. */
export async function getPayeeSuggestions(): Promise<string[]> {
  const supabase = await createClientServer();
  const [payees, suppliers] = await Promise.all([
    supabase.from("payables").select("payee_name"),
    supabase.from("suppliers").select("supplier_name"),
  ]);

  const names = new Map<string, string>();
  for (const name of [
    ...(payees.data ?? []).map((r) => r.payee_name),
    ...(suppliers.data ?? []).map((r) => r.supplier_name),
  ]) {
    const clean = name?.trim();
    if (clean && !names.has(clean.toLowerCase())) {
      names.set(clean.toLowerCase(), clean);
    }
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b));
}

/** Adds an outgoing payment, or updates one when `id` is given. */
export async function savePayable(input: {
  id?: number;
  payee_name: string;
  description: string;
  total_amount: number;
  /** YYYY-MM-DD */
  entry_date: string;
  payments: { amount: number; paid_on: string; method: string; bank: string }[];
}): Promise<FormState> {
  const supabase = await createClientServer();
  const user = await getAuthUser(supabase);
  if (!user) return { success: false, message: "Not authenticated." };

  if (!input.payee_name.trim()) {
    return { success: false, message: "Enter who the payment is to." };
  }
  if (!Number.isFinite(input.total_amount) || input.total_amount <= 0) {
    return { success: false, message: "Enter an amount above zero." };
  }
  if (!DAY.test(input.entry_date)) {
    return { success: false, message: "Choose a date." };
  }
  for (const payment of input.payments) {
    if (!Number.isFinite(payment.amount) || payment.amount < 0) {
      return {
        success: false,
        message: "Enter a valid amount for every payment.",
      };
    }
    if (!DAY.test(payment.paid_on)) {
      return { success: false, message: "Every payment needs a date." };
    }
  }

  const { error } = await supabase.rpc("save_payable", {
    p_id: input.id ?? null,
    p_payee: input.payee_name,
    p_description: input.description,
    p_total: input.total_amount,
    p_entry_date: input.entry_date,
    p_payments: input.payments
      .filter((p) => p.amount > 0)
      .map((p) => ({
        amount: p.amount,
        paid_on: p.paid_on,
        method: p.method,
        bank: p.method === "Cash" ? "" : p.bank.trim(),
      })),
  });

  if (error) {
    console.error("Save Payable Error:", error.message);
    return { success: false, message: error.message };
  }

  revalidatePath("/payments");
  return {
    success: true,
    message: input.id ? "Payment updated." : "Payment added.",
  };
}

export async function deletePayable(id: number): Promise<FormState> {
  const supabase = await createClientServer();

  const { error } = await supabase.from("payables").delete().eq("id", id);
  if (error) {
    console.error("Delete Payable Error:", error.message);
    return { success: false, message: `Could not delete: ${error.message}` };
  }

  revalidatePath("/payments");
  return { success: true, message: "Payment deleted." };
}
