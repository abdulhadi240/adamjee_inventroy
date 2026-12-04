import {
  DashboardIcon,
  InventoryIcon,
  CategoriesIcon,
  BundlesIcon,
  ReportsIcon,
  SuppliersIcon,
  SalesIcon,
  CustomersIcon,
  ExpensesIcon,
  DebtsIcon,
  PaymentsOutIcon,
  SettingsIcon,
} from "@/components/icons";
import type { LucideIcon } from "lucide-react";

export const LOW_STOCK_THRESHOLD = 10;

export interface NavLink {
  href: string;
  label: string;
  icon: LucideIcon;
}

export interface NavSection {
  title: string;
  links: NavLink[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    title: "Overview",
    links: [
      { href: "/dashboard", label: "Dashboard", icon: DashboardIcon },
      { href: "/reports", label: "Reports", icon: ReportsIcon },
    ],
  },
  {
    title: "Stock",
    links: [
      { href: "/inventory", label: "Inventory", icon: InventoryIcon },
      { href: "/bundles", label: "Bundles", icon: BundlesIcon },
      { href: "/categories", label: "Categories", icon: CategoriesIcon },
      { href: "/suppliers", label: "Suppliers", icon: SuppliersIcon },
    ],
  },
  {
    title: "Sales",
    links: [
      { href: "/sales", label: "Sales", icon: SalesIcon },
      { href: "/customers", label: "Customers", icon: CustomersIcon },
    ],
  },
  {
    title: "Money",
    links: [
      { href: "/debts", label: "Debts", icon: DebtsIcon },
      { href: "/payments", label: "Payments", icon: PaymentsOutIcon },
      { href: "/expenses", label: "Expenses", icon: ExpensesIcon },
    ],
  },
];

export const MAIN_NAV_LINKS: NavLink[] = NAV_SECTIONS.flatMap((s) => s.links);

export const FOOTER_NAV_LINKS: NavLink[] = [
  { href: "/settings", label: "Settings", icon: SettingsIcon },
];

export const PAYMENT_METHODS = [
  { label: "Cash", value: "Cash" },
  { label: "Card", value: "Card" },
  { label: "Bank Transfer", value: "Bank Transfer" },
];

export const PAYMENT_STATUSES = [
  { label: "Paid", value: "Paid" },
  // Part of the amount received; the rest is still owed
  { label: "Partial", value: "Partial" },
  { label: "Debt", value: "Debt" },
];

// Offered when adding an expense; any other name can be typed in as well
export const DEFAULT_EXPENSE_CATEGORIES = [
  "Rent",
  "Salaries",
  "Electricity",
  "Internet & phone",
  "Transport",
  "Repairs & maintenance",
  "Food & tea",
  "Marketing",
  "Other",
];

export const ORDER_STATUSES = [
  { label: "Pending", value: "Pending" },
  { label: "Shipped", value: "Shipped" },
  { label: "Completed", value: "Completed" },
];

/** Starter suggestions only; anything the user types is added to the list. */
export const DEFAULT_BUNDLE_TYPES = ["PC", "Laptop"];

export const DEFAULT_COMPONENT_NAMES = [
  "Processor",
  "Motherboard",
  "RAM",
  "Graphics card",
  "SSD",
  "Hard drive",
  "Power supply",
  "Casing",
];
