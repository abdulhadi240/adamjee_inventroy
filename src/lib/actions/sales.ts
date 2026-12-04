"use server";

import { revalidatePath } from "next/cache";
import { createClientServer } from "@/lib/supabase/server";
import {
  FormState,
  ReplacementItem,
  SaleItemState,
  SalesStatsData,
} from "@/lib/types";
import { getAuthUser } from "@/lib/supabase/auth";

export async function insertSale(
  previousState: FormState,
  formData: FormData,
): Promise<FormState> {
  const supabase = await createClientServer();
  const user = await getAuthUser(supabase);
  if (!user) return { success: false, message: "Not authenticated" };

  // No customer selected = walk-in sale (null)
  const customer_id = Number(formData.get("customer_id")) || null;
  const payment_method = formData.get("payment_method") as string;
  const sale_date = formData.get("sale_date") as string;
  const notes = formData.get("notes") as string;
  const itemsJSON = formData.get("items") as string;
  const replacementsJSON = formData.get("replacements") as string | null;
  // Set when an existing sale is being edited instead of a new one recorded
  const saleId = Number(formData.get("sale_id")) || null;
  // What was paid, when and how: [{amount, paid_on, method, bank}]
  let payments: {
    amount: number;
    paid_on: string;
    method: string;
    bank: string;
  }[];
  let removeTradeIns: number[];
  try {
    payments = (
      JSON.parse((formData.get("payments") as string) || "[]") as {
        amount: unknown;
        paid_on: unknown;
        method: unknown;
        bank: unknown;
      }[]
    ).map((p) => ({
      amount: Number(p.amount),
      paid_on: String(p.paid_on ?? ""),
      method: String(p.method ?? "").trim(),
      bank: String(p.bank ?? "").trim(),
    }));
    removeTradeIns = (
      JSON.parse(
        (formData.get("remove_trade_ins") as string) || "[]",
      ) as unknown[]
    ).map(Number);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
  } catch (err) {
    return { success: false, message: "Invalid payment data." };
  }
  for (const payment of payments) {
    if (!Number.isFinite(payment.amount) || payment.amount < 0) {
      return {
        success: false,
        message: "Enter a valid amount for every payment.",
      };
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(payment.paid_on)) {
      return { success: false, message: "Every payment needs a date." };
    }
  }
  if (removeTradeIns.some((id) => !Number.isInteger(id))) {
    return { success: false, message: "Invalid replacement item." };
  }
  // A sale paid on the spot: whatever is due counts as received on its date
  const payInFull = formData.get("pay_in_full") === "1";

  // Sent to create_new_sale as one list; "kind" tells the lines apart
  type SaleLine =
    | { product_id: number; quantity: number; price?: number }
    | {
        kind: "third_party";
        description: string;
        third_party_name: string;
        cost: number;
        price: number;
        quantity: number;
      }
    | {
        kind: "replacement";
        product_name: string;
        product_type: string;
        product_category: string;
        quantity: number;
        value: number;
        sell_price: number;
      };

  const isAmount = (n: number) => Number.isFinite(n) && n >= 0;

  let items: SaleLine[];
  try {
    const sold: SaleLine[] = JSON.parse(itemsJSON).map(
      (item: SaleItemState): SaleLine => {
        const quantity = parseInt(item.quantity, 10);

        // Not from inventory: bought in from another seller for this sale
        if (item.description !== undefined) {
          return {
            kind: "third_party",
            description: item.description.trim(),
            third_party_name: (item.third_party_name ?? "").trim(),
            cost: Number(item.cost ?? 0),
            price: Number(item.price ?? 0),
            quantity,
          };
        }

        // The price charged, when it was changed in the cart (e.g. a discount).
        // Left out, the sale uses the product's sell price.
        const price =
          item.price === undefined || item.price === ""
            ? undefined
            : Number(item.price);
        return {
          product_id: parseInt(item.product_id, 10),
          quantity,
          ...(price !== undefined && { price }),
        };
      },
    );
    // An edited sale may keep only lines sold out of a bundle, which are not
    // part of this list; the database rejects a sale left with no lines at all
    if (sold.length === 0 && !saleId)
      return { success: false, message: "Cart is empty." };

    // Items the customer handed over as part payment
    // Replacement items are fixed once the sale exists
    const replacements: SaleLine[] = (
      saleId ? [] : (JSON.parse(replacementsJSON || "[]") as ReplacementItem[])
    ).map((r) => ({
      kind: "replacement",
      product_name: String(r.product_name ?? "").trim(),
      product_type: String(r.product_type ?? "").trim(),
      product_category: String(r.product_category ?? "").trim(),
      quantity: Number(r.quantity),
      value: Number(r.value),
      sell_price: Number(r.sell_price),
    }));

    items = [...sold, ...replacements];

    for (const line of items) {
      if (!Number.isInteger(line.quantity) || line.quantity <= 0)
        return { success: false, message: "Every item needs a quantity." };
      if (!("kind" in line)) {
        if (line.price !== undefined && !isAmount(line.price))
          return {
            success: false,
            message: "Enter a valid price for every item.",
          };
      } else if (line.kind === "third_party") {
        if (!line.description)
          return {
            success: false,
            message: "Describe every third-party item.",
          };
        if (!isAmount(line.cost) || !isAmount(line.price))
          return {
            success: false,
            message: "Enter a valid cost and price for every third-party item.",
          };
      } else {
        if (!line.product_name)
          return {
            success: false,
            message: "Every replacement item needs a name.",
          };
        if (!isAmount(line.value) || !isAmount(line.sell_price))
          return {
            success: false,
            message:
              "Enter a valid value and price for every replacement item.",
          };
      }
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
  } catch (err) {
    return { success: false, message: "Invalid items data." };
  }

  const details = {
    p_customer_id: customer_id,
    p_payment_method: payment_method,
    p_sale_date: sale_date || new Date().toISOString(),
    p_notes: notes,
    p_items: items,
    p_payments: payments.filter((p) => p.amount > 0),
  };

  // Each saves the items, the payments and (when editing) any removed
  // replacement together, so a failure leaves the sale as it was
  const { error } = saleId
    ? await supabase.rpc("edit_sale", {
        p_sale_id: saleId,
        ...details,
        p_remove_trade_ins: removeTradeIns,
      })
    : await supabase.rpc("record_sale", {
        p_user_id: user.id,
        ...details,
        p_pay_in_full: payInFull,
        // The bank a paid-on-the-spot sale went into, if it was not cash
        p_bank_name:
          ((formData.get("bank_name") as string) || "").trim() || null,
      });

  if (error) {
    console.error("Sale RPC Error:", error.message);
    return { success: false, message: error.message };
  }

  revalidatePath("/sales");
  revalidatePath("/inventory");
  revalidatePath("/dashboard");
  revalidatePath("/reports");

  return {
    success: true,
    message: saleId ? "Sale updated." : "Sale recorded successfully!",
  };
}

export async function updateSale(
  previousState: FormState | null,
  formData: FormData,
): Promise<FormState> {
  const supabase = await createClientServer();
  const id = Number(formData.get("sale_id"));
  const payment_status = formData.get("payment_status") as string;
  const payment_method = formData.get("payment_method") as string;
  const sale_date = formData.get("sale_date") as string;

  if (!id) {
    return { success: false, message: "Invalid Sale ID." };
  }

  const { error } = await supabase
    .from("sales")
    .update({
      payment_status,
      payment_method,
      sale_date: sale_date || null,
    })
    .eq("id", id);

  if (error) {
    console.error("Update Sale Error:", error.message);
    return { success: false, message: error.message };
  }

  revalidatePath("/sales");
  return { success: true, message: "Sale updated successfully." };
}

export async function deleteSale(saleId: number): Promise<FormState> {
  const supabase = await createClientServer();

  const { error: deleteError } = await supabase
    .from("sales")
    .delete()
    .eq("id", saleId);

  if (deleteError) {
    console.error("Delete Error:", deleteError.message);
    return { success: false, message: deleteError.message };
  }

  revalidatePath("/sales");
  revalidatePath("/inventory");
  revalidatePath("/dashboard");
  revalidatePath("/reports");
  return { success: true, message: "Sale deleted and stock restored." };
}

// Everything the sales screens need about one sale: enough to list it, show
// its invoice and open it for editing.
const SALE_FIELDS = `
      id, invoice_code, total_amount, trade_in_total, amount_paid, payment_method, payment_status, sale_date,
      customer_id, notes,
      customer:customers ( name ),
      trade_ins:sale_trade_ins ( id, product_name, quantity, unit_value, product_id ),
      payments:sale_payments ( id, amount, paid_on, payment_method, bank_name ),
      items:sales_items (
        quantity, price_at_sale, cost_at_sale, description, third_party_name,
        product_id, bundle_component_id,
        product:products ( id, product_name, product_type, product_category )
      )`;

/**
 * Payments received, newest first: one row per payment rather than per
 * invoice, so money that came in today shows under today whenever the sale
 * itself was made.
 */
export async function getPaginatedPayments(
  page: number,
  pageSize: number,
  searchQuery?: string,
  /** A customer id, or "walk_in" for sales with no customer. */
  customerFilter?: string | null,
  methodFilter?: string | null,
  /** Only payments received on or after this day (YYYY-MM-DD). */
  fromDay?: string | null,
) {
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const supabase = await createClientServer();

  let query = supabase
    .from("sale_payments")
    .select(
      `
      id, amount, paid_on, payment_method, bank_name,
      sale:sales!inner (${SALE_FIELDS}
      )
    `,
      { count: "exact" },
    )
    .order("paid_on", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);

  if (fromDay) {
    query = query.gte("paid_on", fromDay);
  }
  if (methodFilter) {
    query = query.eq("payment_method", methodFilter);
  }
  if (searchQuery) {
    query = query.ilike("sale.invoice_code", `%${searchQuery}%`);
  }
  if (customerFilter === "walk_in") {
    query = query.is("sale.customer_id", null);
  } else if (customerFilter) {
    query = query.eq("sale.customer_id", customerFilter);
  }

  const { data, error, count } = await query;
  if (error) throw error;

  return { data, total: count ?? 0 };
}

export async function getPaginatedSales(
  page: number,
  pageSize: number,
  statusFilter: string | null,
  methodFilter: string | null,
  searchQuery?: string,
  /** A customer id, or "walk_in" for sales with no customer. */
  customerFilter?: string | null,
  /** "replacement" or "third_party". */
  typeFilter?: string | null,
  /** Only sales on or after this moment (ISO timestamp). */
  dateFrom?: string | null,
) {
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const supabase = await createClientServer();

  // A second, inner-joined copy of the items keeps only sales that have a
  // third-party line. "items" below is untouched, so it still lists them all.
  const thirdPartyOnly = typeFilter === "third_party";

  let query = supabase
    .from("sales")
    .select(
      `
      ${SALE_FIELDS}${thirdPartyOnly ? ", third_party_lines:sales_items!inner ( id )" : ""}
    `,
      { count: "exact" },
    )
    .range(from, to)
    .order("invoice_code", { ascending: false });

  if (statusFilter) {
    query = query.eq("payment_status", statusFilter);
  }

  if (methodFilter) {
    query = query.eq("payment_method", methodFilter);
  }

  if (searchQuery) {
    query = query.ilike("invoice_code", `%${searchQuery}%`);
  }

  if (customerFilter === "walk_in") {
    query = query.is("customer_id", null);
  } else if (customerFilter) {
    query = query.eq("customer_id", customerFilter);
  }

  if (thirdPartyOnly) {
    query = query.is("third_party_lines.product_id", null);
  } else if (typeFilter === "replacement") {
    query = query.gt("trade_in_total", 0);
  }

  if (dateFrom) {
    query = query.gte("sale_date", dateFrom);
  }

  const { data, error, count } = await query;
  if (error) throw error;

  return { data, total: count ?? 0 };
}

export async function getOverallSalesStats(): Promise<SalesStatsData | null> {
  const supabase = await createClientServer();

  const user = await getAuthUser(supabase);
  if (!user) {
    return null;
  }

  const { data, error } = await supabase
    .rpc("get_overall_sales_stats", {
      p_user_id: user.id,
    })
    .single<SalesStatsData>();

  if (error) {
    console.error("Error fetching sales stats (RPC):", error.message);
    return null;
  }

  return data;
}
