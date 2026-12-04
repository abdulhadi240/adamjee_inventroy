"use client";

import Link from "next/link";
import {
  ArrowRight,
  ArrowUpFromLine,
  CalendarDays,
  CalendarRange,
  HandCoins,
  Tags,
  Truck,
} from "lucide-react";
import { AnimatedCard, AnimatedNumber, CardHeader } from "@/components/ui/motion";
import { DashboardData, ProductStats } from "@/lib/types";

/** Money paid out to suppliers and others, and what is still owed to them. */
export default function PaymentsOutCard({
  payouts,
  products,
}: {
  payouts: DashboardData["payouts"];
  products: ProductStats;
}) {
  const rows = [
    {
      label: "Paid today",
      value: payouts.paidToday,
      icon: CalendarDays,
      text: "text-amber-600",
    },
    {
      label: "Paid this month",
      value: payouts.paidThisMonth,
      icon: CalendarRange,
      text: "text-navy-600",
    },
    {
      label: "Still to pay",
      value: payouts.stillToPay,
      icon: HandCoins,
      text: "text-rose-600",
    },
  ];

  return (
    <AnimatedCard>
      <CardHeader
        title="Payments out"
        subtitle={`${payouts.openCount} ${
          payouts.openCount === 1 ? "entry" : "entries"
        } not yet paid in full`}
        icon={ArrowUpFromLine}
        action={
          <Link
            href="/payments"
            className="group inline-flex items-center gap-1 text-xs font-semibold text-navy-600 hover:text-navy-800"
          >
            Payments
            <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
          </Link>
        }
      />

      <div className="space-y-2">
        {rows.map(({ label, value, icon: Icon, text }) => (
          <div key={label} className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-2 text-muted">
              <Icon className={`size-4 ${text}`} />
              {label}
            </span>
            <span className="font-semibold tabular-nums text-ink">
              <AnimatedNumber value={value} format="currency" />
            </span>
          </div>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-line pt-4">
        <div className="rounded-xl bg-canvas p-3">
          <Truck className="size-4 text-navy-500" />
          <p className="mt-1.5 text-lg font-semibold tabular-nums">
            <AnimatedNumber value={products.suppliers} />
          </p>
          <p className="text-[11px] text-muted">Suppliers</p>
        </div>
        <div className="rounded-xl bg-canvas p-3">
          <Tags className="size-4 text-navy-500" />
          <p className="mt-1.5 text-lg font-semibold tabular-nums">
            <AnimatedNumber value={products.categories} />
          </p>
          <p className="text-[11px] text-muted">Categories</p>
        </div>
      </div>
    </AnimatedCard>
  );
}
