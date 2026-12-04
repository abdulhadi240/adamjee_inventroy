import type { Metadata } from "next";
import DebtClient from "@/components/features/debts/DebtClient";

export const metadata: Metadata = { title: "Debts" };

export default function DebtsPage() {
  return <DebtClient />;
}
