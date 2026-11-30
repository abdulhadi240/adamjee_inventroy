import type { Metadata } from "next";
import ExpenseClient from "@/components/features/expenses/ExpenseClient";

export const metadata: Metadata = { title: "Expenses" };

export default function ExpensesPage() {
  return <ExpenseClient />;
}
