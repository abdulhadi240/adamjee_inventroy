import type { Metadata } from "next";
import PayablesClient from "@/components/features/payables/PayablesClient";

export const metadata: Metadata = { title: "Payments" };

export default function PaymentsPage() {
  return <PayablesClient />;
}
