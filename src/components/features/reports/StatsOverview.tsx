"use client";

import {
  Banknote,
  Coins,
  Percent,
  PiggyBank,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { Stagger, StatTile } from "@/components/ui/motion";
import { FinancialSummary } from "@/lib/types";

interface StatsOverviewProps {
  summary: FinancialSummary;
}

export default function StatsOverview({ summary }: StatsOverviewProps) {
  const tx = summary.totalTransactions ?? 0;
  const expenses = Number(summary.totalExpenses ?? 0);
  return (
    <Stagger className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <StatTile
        label="Gross revenue"
        value={Number(summary.totalRevenue)}
        format="currency"
        icon={Banknote}
        hint={`Received on ${tx} ${tx === 1 ? "sale" : "sales"} in period`}
      />
      <StatTile
        label="Cost of goods sold"
        value={Number(summary.totalCost)}
        format="currency"
        icon={Coins}
        tone="red"
        hint="Buy price of what was paid for"
      />
      <StatTile
        label="Gross profit"
        value={Number(summary.grossProfit)}
        format="currency"
        icon={TrendingUp}
        tone="green"
        hint="Revenue minus cost of goods"
      />
      <StatTile
        label="Expenses"
        value={expenses}
        format="currency"
        icon={Wallet}
        tone="amber"
        hint="Rent, salaries and other running costs"
      />
      <StatTile
        label="Net profit"
        value={Number(summary.netProfit ?? summary.grossProfit)}
        format="currency"
        icon={PiggyBank}
        tone={Number(summary.netProfit ?? 0) < 0 ? "red" : "green"}
        hint="Gross profit minus expenses"
        featured
      />
      <StatTile
        label="Profit margin"
        value={Number(summary.marginPercent)}
        format="percent"
        icon={Percent}
        tone="navy"
        hint="Gross profit as share of revenue"
      />
    </Stagger>
  );
}
