"use server";

import { revalidatePath } from "next/cache";
import { createClientServer } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/auth";
import { DebtSale, FormState } from "@/lib/types";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Every sale that still has money owed on it, oldest first. */
export async function getDebtSales(): Promise<DebtSale[]> {
  const supabase = await createClientServer();

  const { data, error } = await supabase
    .from("sales")
    .select(
      `
      id, invoice_code, sale_date, total_amount, trade_in_total, amount_paid,
      payment_status, customer_id,
      customer:customers ( id, name, contact_number ),
      payments:sale_payments ( id, amount, paid_on, payment_method, bank_name )
    `
    )
    .neq("payment_status", "Paid")
    .order("sale_date", { ascending: true });

  if (error) {
    console.error("Error fetching debts:", error.message);
    return [];
  }

  return data as unknown as DebtSale[];
}

/**
 * Records money received against a sale's balance. The sale's status follows:
 * it becomes Paid once nothing is owed.
 */
export async function receiveDebtPayment(input: {
  sale_id: number;
  amount: number;
  /** YYYY-MM-DD */
  paid_on: string;
  method: string;
  bank: string;
}): Promise<FormState> {
  const supabase = await createClientServer();
  const user = await getAuthUser(supabase);
  if (!user) return { success: false, message: "Not authenticated." };

  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return { success: false, message: "Enter the amount received." };
  }
  if (!DAY.test(input.paid_on)) {
    return { success: false, message: "Choose the date it was received." };
  }

  // The payments already on the sale are kept as they are; this adds one more
  const { data: existing, error: fetchError } = await supabase
    .from("sale_payments")
    .select("amount, paid_on, payment_method, bank_name")
    .eq("sales_id", input.sale_id)
    .order("paid_on")
    .order("id");

  if (fetchError) {
    console.error("Debt payment fetch error:", fetchError.message);
    return { success: false, message: "Could not load the sale's payments." };
  }

  const payments = [
    ...existing.map((p) => ({
      amount: Number(p.amount),
      paid_on: p.paid_on,
      method: p.payment_method ?? "",
      bank: p.bank_name ?? "",
    })),
    {
      amount: Math.round(input.amount * 100) / 100,
      paid_on: input.paid_on,
      method: input.method,
      bank: input.method === "Cash" ? "" : input.bank.trim(),
    },
  ];

  const { error } = await supabase.rpc("set_sale_payments", {
    p_sale_id: input.sale_id,
    p_payments: payments,
    p_pay_in_full: false,
    p_payment_method: input.method,
  });

  if (error) {
    console.error("Debt payment error:", error.message);
    return { success: false, message: error.message };
  }

  revalidatePath("/debts");
  revalidatePath("/sales");
  revalidatePath("/dashboard");
  revalidatePath("/reports");
  return { success: true, message: "Payment recorded." };
}
