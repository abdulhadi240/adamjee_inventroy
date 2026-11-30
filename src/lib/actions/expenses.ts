"use server";

import { revalidatePath } from "next/cache";
import { createClientServer } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/auth";
import { DEFAULT_EXPENSE_CATEGORIES } from "@/lib/constants";
import { Expense, ExpenseStats, FormState } from "@/lib/types";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Expenses, newest first. */
export async function getPaginatedExpenses(
  page: number,
  pageSize: number,
  category?: string | null,
  /** Only expenses on or after this day (YYYY-MM-DD). */
  fromDay?: string | null,
  searchQuery?: string
) {
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const supabase = await createClientServer();

  let query = supabase
    .from("expenses")
    .select("id, expense_date, category, description, amount, payment_method", {
      count: "exact",
    })
    .order("expense_date", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);

  if (category) query = query.eq("category", category);
  if (fromDay) query = query.gte("expense_date", fromDay);
  if (searchQuery) {
    // Commas and brackets would break the filter list below
    const term = searchQuery.replace(/[,()]/g, " ").trim();
    if (term) {
      query = query.or(`description.ilike.%${term}%,category.ilike.%${term}%`);
    }
  }

  const { data, error, count } = await query;
  if (error) throw error;

  return { data: data as Expense[], total: count ?? 0 };
}

/**
 * Totals for the stat tiles. The days are worked out in the browser, so
 * "today" and "this month" follow the shop's own clock.
 */
export async function getExpenseStats(
  today: string,
  monthStart: string
): Promise<ExpenseStats> {
  const empty = { today: 0, thisMonth: 0, allTime: 0, count: 0 };
  if (!DAY.test(today) || !DAY.test(monthStart)) return empty;

  const supabase = await createClientServer();
  const { data, error } = await supabase
    .from("expenses")
    .select("amount, expense_date");

  if (error) {
    console.error("Error fetching expense stats:", error.message);
    return empty;
  }

  const stats = { ...empty, count: data.length };
  for (const row of data) {
    const amount = Number(row.amount);
    stats.allTime += amount;
    if (row.expense_date >= monthStart) stats.thisMonth += amount;
    if (row.expense_date === today) stats.today += amount;
  }
  return stats;
}

/** Categories to offer: the usual ones plus every one used so far. */
export async function getExpenseCategories(): Promise<string[]> {
  const supabase = await createClientServer();
  const { data, error } = await supabase.from("expenses").select("category");

  if (error) {
    console.error("Error fetching expense categories:", error.message);
    return DEFAULT_EXPENSE_CATEGORIES;
  }

  const names = new Map(
    DEFAULT_EXPENSE_CATEGORIES.map((name) => [name.toLowerCase(), name])
  );
  for (const row of data) {
    const name = row.category?.trim();
    if (name && !names.has(name.toLowerCase())) {
      names.set(name.toLowerCase(), name);
    }
  }
  return [...names.values()];
}

/** Adds an expense, or updates one when `id` is given. */
export async function saveExpense(input: {
  id?: number;
  expense_date: string;
  category: string;
  description: string;
  amount: number;
  payment_method: string;
}): Promise<FormState> {
  const supabase = await createClientServer();
  const user = await getAuthUser(supabase);
  if (!user) return { success: false, message: "Not authenticated." };

  const category = input.category.trim();
  if (!category) return { success: false, message: "Choose a category." };
  if (!DAY.test(input.expense_date)) {
    return { success: false, message: "Choose the date of the expense." };
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return { success: false, message: "Enter an amount above zero." };
  }

  const values = {
    expense_date: input.expense_date,
    category,
    description: input.description.trim() || null,
    amount: Math.round(input.amount * 100) / 100,
    payment_method: input.payment_method || null,
  };

  const { error } = input.id
    ? await supabase.from("expenses").update(values).eq("id", input.id)
    : await supabase.from("expenses").insert({ ...values, user_id: user.id });

  if (error) {
    console.error("Save Expense Error:", error.message);
    return { success: false, message: `Could not save: ${error.message}` };
  }

  revalidatePath("/expenses");
  revalidatePath("/reports");
  return {
    success: true,
    message: input.id ? "Expense updated." : "Expense added.",
  };
}

export async function deleteExpense(id: number): Promise<FormState> {
  const supabase = await createClientServer();

  const { error } = await supabase.from("expenses").delete().eq("id", id);
  if (error) {
    console.error("Delete Expense Error:", error.message);
    return { success: false, message: `Could not delete: ${error.message}` };
  }

  revalidatePath("/expenses");
  revalidatePath("/reports");
  return { success: true, message: "Expense deleted." };
}
