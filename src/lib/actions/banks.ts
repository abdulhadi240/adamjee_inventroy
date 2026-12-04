"use server";

import { revalidatePath } from "next/cache";
import { createClientServer } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/auth";
import { BankAccount, FormState } from "@/lib/types";

/** The shop's bank accounts, by name. */
export async function getBankAccounts(): Promise<BankAccount[]> {
  const supabase = await createClientServer();

  const { data, error } = await supabase
    .from("bank_accounts")
    .select("id, name")
    .order("name");

  if (error) {
    console.error("Error fetching bank accounts:", error.message);
    return [];
  }
  return data;
}

/** Adds a bank account. Only a name is kept. */
export async function createBankAccount(
  name: string
): Promise<FormState<BankAccount>> {
  const supabase = await createClientServer();
  const user = await getAuthUser(supabase);
  if (!user) return { success: false, message: "Not authenticated." };

  const clean = name.trim();
  if (!clean) return { success: false, message: "Enter the bank's name." };

  const { data, error } = await supabase
    .from("bank_accounts")
    .insert({ name: clean, user_id: user.id })
    .select("id, name")
    .single();

  if (error) {
    // 23505 = unique violation: the name is already in the list
    if (error.code === "23505") {
      return { success: false, message: `"${clean}" is already in your list.` };
    }
    console.error("Create Bank Account Error:", error.message);
    return { success: false, message: `Could not add: ${error.message}` };
  }

  revalidatePath("/settings");
  return { success: true, message: "Bank account added.", data };
}

/**
 * Removes a bank account from the list. Payments already recorded against it
 * keep the name they were saved with.
 */
export async function deleteBankAccount(id: number): Promise<FormState> {
  const supabase = await createClientServer();

  const { error } = await supabase.from("bank_accounts").delete().eq("id", id);
  if (error) {
    console.error("Delete Bank Account Error:", error.message);
    return { success: false, message: `Could not remove: ${error.message}` };
  }

  revalidatePath("/settings");
  return { success: true, message: "Bank account removed." };
}
