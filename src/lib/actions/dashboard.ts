"use server";

import { createClientServer } from "@/lib/supabase/server";
import { ChartData, DashboardCardStats } from "@/lib/types";
import { LOW_STOCK_THRESHOLD } from "@/lib/constants";
import { getAuthUser } from "@/lib/supabase/auth";

export async function getDashboardStats(period: string = "monthly") {
  const supabase = await createClientServer();
  const user = await getAuthUser(supabase);
  if (!user) return null;

  // All queries are independent, so run them in one parallel batch
  const [
    { data: salesStats, error: salesError },
    { data: productsData },
    { data: orders },
    { data: incomingItems },
    { count: supplierCount },
    { data: salesItems },
    { data: chartData, error: chartError },
    { data: expenseRows, error: expensesError },
    { data: payoutRows },
    { data: openPayables },
  ] = await Promise.all([
    supabase
      .rpc("get_dashboard_card_stats", { p_user_id: user.id })
      .single<DashboardCardStats>(),
    supabase
      .from("products")
      .select(
        "id, product_name, amount_stock, product_category, product_image, sell_price, low_stock_alerts"
      )
      .is("archived_at", null),
    supabase.from("orders").select("id, total_cost, status, created_at"),
    supabase
      .from("order_items")
      .select(
        `
      quantity,
      order:orders!inner(status)
    `
      )
      .in("orders.status", ["Pending", "Shipped"]),
    supabase.from("suppliers").select("*", { count: "exact", head: true }),
    supabase
      .from("sales_items")
      .select("product_id, quantity, sale:sales!inner(user_id)")
      .eq("sale.user_id", user.id),
    supabase.rpc("get_dashboard_chart_data", {
      p_user_id: user.id,
      p_period: period,
    }),
    supabase.from("expenses").select("amount, expense_date"),
    supabase.from("payable_payments").select("amount, paid_on"),
    supabase
      .from("payables")
      .select("total_amount, amount_paid")
      .neq("payment_status", "Paid"),
  ]);

  if (salesError) {
    console.error("Error fetching dashboard card stats:", salesError.message);
  }
  if (chartError) {
    console.error("Error fetching chart data:", chartError.message);
  }

  if (expensesError) {
    console.error("Error fetching expenses:", expensesError.message);
  }

  // "Today" and "this month" on the shop's own calendar, not the server's
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
  }).format(new Date());
  const monthStart = `${today.slice(0, 7)}-01`;

  const expenses = { allTime: 0, thisMonth: 0, today: 0 };
  for (const row of expenseRows ?? []) {
    const amount = Number(row.amount);
    expenses.allTime += amount;
    if (row.expense_date >= monthStart) expenses.thisMonth += amount;
    if (row.expense_date === today) expenses.today += amount;
  }

  // Money paid out to suppliers and others, and what is still owed to them
  const payouts = {
    paidToday: 0,
    paidThisMonth: 0,
    stillToPay: 0,
    openCount: openPayables?.length ?? 0,
  };
  for (const row of payoutRows ?? []) {
    const amount = Number(row.amount);
    if (row.paid_on >= monthStart) payouts.paidThisMonth += amount;
    if (row.paid_on === today) payouts.paidToday += amount;
  }
  for (const row of openPayables ?? []) {
    payouts.stillToPay += Math.max(
      Number(row.total_amount) - Number(row.amount_paid ?? 0),
      0
    );
  }

  const totalRevenue = salesStats?.total_revenue || 0;
  const totalProfit = salesStats?.total_profit || 0;
  const totalCost = salesStats?.total_cost || 0;
  const totalQuantitySold = salesStats?.total_qty_sold || 0;

  const quantityInHand =
    productsData?.reduce((sum, p) => sum + p.amount_stock, 0) || 0;
  const uniqueCategories = new Set(productsData?.map((p) => p.product_category))
    .size;

  const totalPurchaseOrders =
    orders?.reduce((sum, p) => sum + p.total_cost, 0) || 0;
  const shippedOrders =
    orders?.filter((p) => p.status === "Shipped").length || 0;
  const pendingOrders =
    orders?.filter((p) => p.status === "Pending").length || 0;
  const totalOrders = orders?.length || 0;

  const toBeReceived =
    incomingItems?.reduce((sum, item) => sum + item.quantity, 0) || 0;

  const productSalesMap = new Map<string, number>();
  salesItems?.forEach((item) => {
    const pid = String(item.product_id);
    const qty = Number(item.quantity);
    productSalesMap.set(pid, (productSalesMap.get(pid) || 0) + qty);
  });

  const bestSelling =
    productsData
      ?.map((p) => ({
        id: String(p.id),
        name: p.product_name,
        remainingStock: p.amount_stock,
        price: p.sell_price,
        soldQuantity: productSalesMap.get(String(p.id)) || 0,
      }))
      .filter((p) => p.soldQuantity > 0)
      .sort((a, b) => b.soldQuantity - a.soldQuantity)
      .slice(0, 5) || [];

  const lowStock =
    productsData
      ?.filter(
        (p) => p.low_stock_alerts && p.amount_stock < LOW_STOCK_THRESHOLD
      )
      .sort((a, b) => a.amount_stock - b.amount_stock)
      .map((p) => ({
        id: String(p.id),
        name: p.product_name,
        remainingStock: p.amount_stock,
        image: p.product_image,
      })) || [];

  return {
    sales: {
      revenue: totalRevenue,
      profit: totalProfit,
      cost: totalCost,
      quantitySold: totalQuantitySold,
    },
    inventory: {
      quantityInHand: quantityInHand,
      toBeReceived: toBeReceived,
    },
    purchase: {
      cost: totalPurchaseOrders,
      purchase: totalOrders,
      shipped: shippedOrders,
      pending: pendingOrders,
    },
    products: {
      suppliers: supplierCount || 0,
      categories: uniqueCategories,
    },
    bestSelling,
    lowStock,
    charts: (chartData as ChartData[]) || [],
    expenses,
    payouts,
  };
}
