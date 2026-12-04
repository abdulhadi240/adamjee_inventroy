// -----------------------------------------------------------------------------------------------------------------------------
// COMMON
// -----------------------------------------------------------------------------------------------------------------------------

/**
 * Represents the outcome of a form submission or server action.
 */
export type FormState<T = unknown> = {
  /** Indicates whether the form submission was successful. */
  success: boolean;
  /** A feedback message to be displayed to the user. */
  message: string;
  /** The created/updated record, when the action returns one. */
  data?: T;
};

// -----------------------------------------------------------------------------------------------------------------------------
// USERS
// -----------------------------------------------------------------------------------------------------------------------------

/**
 * Represents a registered user in the system.
 */
export interface User {
  /** The unique identifier for the user (UUID). */
  id: string;
  /** The user's email address. */
  email: string;
  /** The user's full display name. */
  name: string;
  /** The public URL of the user's profile picture. */
  profile_picture: string | null;
  /** Timestamp when the user was created (ISO string). */
  created_at?: string;
  /** Timestamp when the user was last updated (ISO string). */
  updated_at?: string;
}

// -----------------------------------------------------------------------------------------------------------------------------
// SUPPLIERS
// -----------------------------------------------------------------------------------------------------------------------------

/**
 * Represents a full supplier record in the system.
 */
export interface Supplier {
  /** The unique identifier for the supplier (UUID). */
  id: string;
  /** The business name of the supplier. */
  supplier_name: string;
  /** The physical address of the supplier. */
  address: string;
  /** The primary contact number for the supplier. */
  contact_number: number;
  /** A link used for making purchases (e.g., website URL). */
  purchase_link: string;
  /** The ID of the user who created/owns this supplier record. */
  user_id: string;
}

/**
 * A minimal representation of a supplier, typically used in dropdowns or selection lists.
 */
export type SupplierOption = {
  /** The unique identifier for the supplier. */
  id: string;
  /** The name of the supplier. */
  supplier_name: string;
  /** The primary contact number. */
  contact_number: number;
};

// -----------------------------------------------------------------------------------------------------------------------------
// CATEGORIES
// -----------------------------------------------------------------------------------------------------------------------------

/**
 * A product category managed on the Categories page.
 * Products reference a category by its name (`products.product_category`).
 */
export type Category = {
  /** The unique identifier for the category. */
  id: number;
  /** The category name, unique per user (case-insensitive). */
  name: string;
};

/**
 * A category along with how many products are filed under it.
 */
export type CategoryWithCount = Category & {
  /** Number of products currently using this category. */
  product_count: number;
};

// -----------------------------------------------------------------------------------------------------------------------------
// BUNDLES
// -----------------------------------------------------------------------------------------------------------------------------

/**
 * A part inside a bundle (e.g. a graphics card inside a PC).
 */
export type BundleComponent = {
  id: number;
  /** The kind of part, e.g. "Processor" (or an inventory item's name). */
  name: string;
  /** The specific part, e.g. "Core i7-10700". */
  model: string | null;
  /** The inventory item this component was picked from, if any. */
  product_id: number | null;
  /** Units the bundle originally came with. */
  quantity: number;
  /** Cost attributed to one unit. */
  unit_cost: number;
  /** Units taken out of the bundle and sold on their own. */
  removed_quantity: number;
  removed_at: string | null;
  /** The catalog item the sold units are recorded under on invoices. */
  removed_product: {
    id: number;
    product_name: string;
    amount_stock: number;
  } | null;
  /** The sales in which units of this component were sold separately. */
  sales: {
    quantity: number;
    price_at_sale: number;
    sale: { id: number; invoice_code: string; sale_date: string } | null;
  }[];
};

/**
 * A complete unit (PC, laptop, ...) bought as one item. It is backed by one
 * inventory product, which is what gets sold.
 */
export type Bundle = {
  id: number;
  /** User-defined kind of bundle, e.g. "PC" or "Laptop". */
  bundle_type: string;
  /** What was paid for the whole unit. */
  total_cost: number;
  notes: string | null;
  created_at: string;
  /** The inventory product representing this bundle. */
  product: {
    id: number;
    product_name: string;
    sell_price: number;
    /** 1 while in stock, 0 once the bundle is sold. */
    amount_stock: number;
    supplier: { id: number; supplier_name: string } | null;
  };
  components: BundleComponent[];
};

/** What is inside a bundle, for the "parts" dropdown shown next to its product. */
export type BundleContents = {
  bundle_id: number;
  bundle_type: string;
  total_cost: number;
  components: Pick<
    BundleComponent,
    "id" | "name" | "model" | "quantity" | "unit_cost" | "removed_quantity"
  >[];
};

/** One component line in the "New bundle" form. */
export type BundleComponentInput = {
  name: string;
  /** The specific part, e.g. "Core i7-10700". Empty when not given. */
  model: string;
  /** Inventory item the component was picked from, or null for a custom one. */
  product_id: number | null;
  quantity: number;
  unit_cost: number;
};

/** Suggestions and pick-lists for the bundle forms. */
export type BundleFormOptions = {
  /** Bundle types: defaults plus every type used so far. */
  types: string[];
  /** Component names: defaults plus every name used so far. */
  componentNames: string[];
  categories: Category[];
  suppliers: { id: number; supplier_name: string }[];
  customers: { id: number; name: string }[];
  /** Standalone inventory items a component can be picked from. */
  products: {
    id: number;
    product_name: string;
    amount_stock: number;
    buy_price: number;
  }[];
};

// -----------------------------------------------------------------------------------------------------------------------------
// PRODUCTS
// -----------------------------------------------------------------------------------------------------------------------------

/**
 * Represents a product available in the inventory.
 */
export interface Product {
  /** The unique identifier for the product. */
  id: number;
  /** The name of the product. */
  product_name: string;
  /** The type or variation of the product (e.g., size, model). */
  product_type: string;
  /** The category the product belongs to. */
  product_category: string;
  /** The current quantity of the product in stock. */
  amount_stock: number;
  /** The cost price (COGS - how much the item was bought for). */
  buy_price: number;
  /** The selling price (how much the item is sold for). */
  sell_price: number;
  /** URL or path to the stored product image. */
  product_image: string;
  /** Optional file object for a new product image (used during creation/update). */
  image_file?: File;
  /** The ID of the user who created/owns this product record. */
  user_id: string;
  /** The ID of the primary supplier for this product. */
  supplier_id: number;
  /** Optional full supplier object, often included via relation fetching. */
  supplier?: Supplier;
}

/**
 * A subset of product details, typically for display tables or selection inputs.
 */
export type ProductOption = {
  /** The unique identifier for the product. */
  id: string;
  /** The name of the product. */
  product_name: string;
  /** The type or variation of the product. */
  product_type: string;
  /** The cost price of the product. */
  buy_price: number;
  /** The selling price of the product. */
  sell_price: number;
  /** The current quantity in stock. */
  amount_stock: number;
  /** The ID of the primary supplier. */
  supplier_id: number;
};

// -----------------------------------------------------------------------------------------------------------------------------
// ORDERS
// -----------------------------------------------------------------------------------------------------------------------------

/**
 * Represents a purchase order made to a supplier (Pembelian).
 */
export interface Order {
  /** The unique identifier for the order. */
  id: number;
  /** The unique transaction code for the order. */
  po_code: string;
  /** The current status of the order (e.g., 'Pending', 'Shipped', 'Completed'). */
  status: string;
  /** The total monetary cost of the entire order. */
  total_cost: number;
  /** The ISO date string when the delivery is expected. */
  expected_delivery_date: string;
  /** A minimal supplier object containing only the name, or null. */
  supplier: { supplier_name: string } | null;
  /** The list of products included in the order. */
  items: {
    quantity: number;
    cost_per_item: number;
    product: {
      id: number;
      product_name: string;
      product_type: string;
      product_category: string;
    } | null;
  }[];
}

/**
 * Represents a single product item within a purchase order.
 */
export type OrderItem = {
  /** The ID of the product being ordered. */
  product_id: string;
  /** The name of the product. */
  product_name: string;
  /** The number of units of the product ordered. */
  quantity: number;
  /** The unit cost price at the time of the order. */
  cost_per_item: number;
};

/**
 * Statistical data related to purchase orders.
 */
export type OrderStatsData = {
  /** The number of orders currently with 'Pending' status. */
  pending_count: number;
  /** The number of orders currently with 'Shipped' status. */
  shipped_count: number;
  /** The total monetary value of all 'Pending' orders. */
  pending_value: number;
  /** The number of orders completed in the last 30 days. */
  completed_30d_count: number;
};

/**
 * Represents the form state for a single item when creating/editing an order.
 * @remarks Values are strings to handle HTML input elements.
 */
export type OrderItemState = {
  product_id: string;
  product_name: string;
  product_type: string;
  quantity: string;
  cost_per_item: string;
};

// -----------------------------------------------------------------------------------------------------------------------------
// SALES
// -----------------------------------------------------------------------------------------------------------------------------

/**
 * Represents a sales transaction to a customer (Penjualan).
 */
export interface Sale {
  /** The unique identifier for the sale. */
  id: number;
  /** The unique invoice or transaction code for the sale. */
  invoice_code: string;
  /** The total amount the customer paid for the sale. */
  total_amount: number;
  /** The calculated total profit generated from this sale. */
  total_profit: number;
  /** The method used for payment ('Cash', 'Card' or 'Bank Transfer'). */
  payment_method: string;
  /** The status of the payment (e.g., 'Paid', 'Pending'). */
  payment_status: string;
  /** The ISO date string when the sale was finalized. */
  sale_date: string;
  /** A minimal customer object containing only the name, or null. */
  customer: { name: string } | null;
  /** The customer's id, or null for a walk-in sale. */
  customer_id: number | null;
  notes: string | null;
  /**
   * Money received so far. Only meaningful for a 'Partial' sale: 'Paid' means
   * everything due was received and 'Debt' means nothing was.
   */
  amount_paid: number | null;
  /** Value of the items the customer handed over as part payment. */
  trade_in_total: number;
  /** Each payment received for this sale, with the day it came in. */
  payments: {
    id: number;
    amount: number;
    /** YYYY-MM-DD */
    paid_on: string;
    /** How this payment was made: Cash, Card or Bank Transfer. */
    payment_method: string | null;
    /** The bank account it went into, for card and transfer payments. */
    bank_name: string | null;
  }[];
  /** Items received from the customer in replacement. */
  trade_ins: {
    id: number;
    product_name: string;
    quantity: number;
    unit_value: number;
    product_id: number | null;
  }[];
  /** The list of products included in the sale. */
  items: {
    quantity: number;
    price_at_sale: number;
    /** Third-party items: what was sold and who it was bought from. */
    description: string | null;
    third_party_name: string | null;
    product_id: number | null;
    cost_at_sale: number | null;
    /** Set when the line was sold out of a bundle from the bundle page. */
    bundle_component_id: number | null;
    product: {
      id: number;
      product_name: string;
      product_type: string;
      product_category: string;
    } | null;
  }[];
}

/** One payment received, together with the sale it was for. */
export type SalePayment = {
  id: number;
  amount: number;
  /** YYYY-MM-DD */
  paid_on: string;
  payment_method: string | null;
  bank_name: string | null;
  sale: Sale;
};

/** A sale with money still owed on it, as listed on the Debts page. */
export type DebtSale = {
  id: number;
  invoice_code: string;
  sale_date: string;
  total_amount: number;
  trade_in_total: number;
  amount_paid: number | null;
  payment_status: string;
  customer_id: number | null;
  customer: {
    id: number;
    name: string;
    contact_number: number | string | null;
  } | null;
  payments: Sale["payments"];
};

/** Money the shop pays to someone else, with the payments made against it. */
export type Payable = {
  id: number;
  payee_name: string;
  description: string | null;
  total_amount: number;
  /** YYYY-MM-DD */
  entry_date: string;
  amount_paid: number;
  /** Paid, Partial, or Debt (nothing paid yet). */
  payment_status: string;
  payments: {
    id: number;
    amount: number;
    /** YYYY-MM-DD */
    paid_on: string;
    payment_method: string | null;
    bank_name: string | null;
  }[];
};

/** Totals shown above the outgoing payments list. */
export type PayableStats = {
  paidToday: number;
  paidThisMonth: number;
  /** What the shop still owes on entries not paid in full. */
  stillToPay: number;
  openCount: number;
};

/** One of the shop's bank accounts; only its name is kept. */
export type BankAccount = {
  id: number;
  name: string;
};

/**
 * Represents a single product item within a sales transaction.
 */
export type SaleItem = {
  /** Identifies the cart line: the product id, or a made-up key for a third-party item. */
  key: string;
  /** The ID of the product being sold; empty for a third-party item. */
  product_id: string;
  /** Set when the item is not from inventory but bought in from another seller. */
  third_party?: {
    /** Who it was bought from. */
    name: string;
    /** What it cost, per unit. */
    cost: number;
  };
  /** The name of the product. */
  product_name: string;
  /** The number of units of the product sold. */
  quantity: number;
  /** The unit price charged in this sale; editable in the cart. */
  sell_price: number;
  /** The product's regular sell price, to show a discount against. */
  list_price: number;
};

/**
 * Statistical data related to sales performance.
 */
export type SalesStatsData = {
  /** The cumulative total revenue (all sales). */
  total_revenue: number;
  /** The cumulative total profit (all sales). */
  total_profit: number;
  /** The total number of completed sales transactions. */
  total_transactions: number;
  /** The total revenue generated specifically today. */
  today_revenue: number;
};

/**
 * Represents the form state for a single item when creating/editing a sale.
 * @remarks Values are strings to handle HTML input elements.
 */
export type SaleItemState = {
  product_id: string;
  quantity: string;
  /** Unit price charged; omitted to use the product's sell price. */
  price?: string;
  /** Third-party items only: what is being sold, who it came from, its unit cost. */
  description?: string;
  third_party_name?: string;
  cost?: string;
};

/**
 * An item the customer hands over as part payment ("replacement"). It becomes
 * a new inventory product and its value is taken off what the customer pays.
 */
export type ReplacementItem = {
  key: string;
  product_name: string;
  product_type: string;
  product_category: string;
  quantity: number;
  /** Value given to the customer per unit; becomes the product's cost price. */
  value: number;
  /** What the shop plans to resell it for. */
  sell_price: number;
};

// -----------------------------------------------------------------------------------------------------------------------------
// CUSTOMERS
// -----------------------------------------------------------------------------------------------------------------------------

/**
 * Represents a customer record in the system.
 */
export interface Customer {
  /** The unique identifier for the customer. */
  id: string;
  /** The full name of the customer. */
  name: string;
  /** The physical address of the customer (optional). */
  address: string | null;
  /** The primary contact number for the customer (optional). */
  contact_number: string | null;
}

/**
 * A minimal representation of a customer, typically used in dropdowns or selection lists.
 */
export type CustomerOption = {
  /** The unique identifier for the customer. */
  id: string;
  /** The full name of the customer. */
  name: string;
  /** The primary contact number for the customer (optional). */
  contact_number: number | null;
};

// -----------------------------------------------------------------------------------------------------------------------------
// FINANCIAL & REPORTING
// -----------------------------------------------------------------------------------------------------------------------------

/**
 * Summary of financial performance metrics.
 * Used for displaying high-level financial cards or report headers.
 */
export interface FinancialSummary {
  /** Total gross income from sales. */
  totalRevenue: number;
  /** Total expenses or Cost of Goods Sold (COGS). */
  totalCost: number;
  /** Net profit calculated as (Revenue - Cost). */
  grossProfit: number;
  /** Profit margin percentage (0-100). */
  marginPercent: number;
  /**
   * Total number of transactions in the selected period.
   * @remarks Optional because not all summary cards require this metric.
   */
  totalTransactions?: number;
  /** Running costs (rent, salaries, ...) paid in the period. */
  totalExpenses?: number;
  /** What is left after expenses: grossProfit minus totalExpenses. */
  netProfit?: number;
}

/** The one-page report: sales, payments, profit and expenses for a period. */
export type SummaryReport = {
  /** YYYY-MM-DD */
  startDay: string;
  endDay: string;
  /** Invoices dated in the period, paid or not. */
  sales: {
    count: number;
    unitsSold: number;
    value: number;
    replacementValue: number;
  };
  /** Money that came in during the period, whenever the sale was made. */
  payments: {
    total: number;
    count: number;
    byMethod: {
      method: string;
      amount: number;
      banks: { name: string; amount: number }[];
    }[];
    /** What customers owe as of today, across all sales. */
    owedNow: number;
  };
  profit: {
    revenue: number;
    costOfGoods: number;
    grossProfit: number;
    expenses: number;
    netProfit: number;
  };
  expenses: {
    total: number;
    count: number;
    byCategory: { category: string; amount: number }[];
  };
};

/** A running cost of the shop that is not a stock purchase. */
export type Expense = {
  id: number;
  /** YYYY-MM-DD */
  expense_date: string;
  category: string;
  description: string | null;
  amount: number;
  payment_method: string | null;
};

/** Totals shown above the expenses list. */
export type ExpenseStats = {
  today: number;
  thisMonth: number;
  allTime: number;
  count: number;
};

/**
 * Represents a single data point for financial visualization charts (Line/Bar).
 */
export interface ProfitChartData {
  /** The date label for the X-axis (e.g., "2023-12-01"). */
  date: string;
  /** Revenue amount for this specific date/period. */
  revenue: number;
  /** Profit amount for this specific date/period. */
  profit: number;
}

/**
 * Performance metrics broken down by product category.
 */
export interface CategoryData {
  /** The name of the product category. */
  category: string;
  /** Total sales volume or revenue for this category. */
  sales: number;
  /** Total profit generated by this category. */
  profit: number;
}

/**
 * The main payload structure for the Financial Report API response.
 */
export interface ReportData {
  /** High-level financial summary. */
  summary: FinancialSummary;
  /** Array of data points for the main financial chart. */
  chartData: ProfitChartData[];
  /** Array of performance metrics per category. */
  categoryPerformance: CategoryData[];
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------
// DASHBOARD TYPES
// ---------------------------------------------------------------------------------------------------------------------------------------------------

/**
 * High-level sales metrics for the dashboard summary card.
 */
export type SalesStats = {
  /** Total revenue from sales. */
  revenue: number;
  /** Total profit generated. */
  profit: number;
  /** Total cost incurred. */
  cost: number;
  /** Total number of individual items sold. */
  quantitySold: number;
};

/**
 * Snapshot of the current inventory status.
 */
export type InventoryStats = {
  /** Total quantity of items currently physically in stock. */
  quantityInHand: number;
  /** Total quantity of items ordered from suppliers but not yet received. */
  toBeReceived: number;
};

/**
 * Summary of procurement and supply chain activities.
 */
export type PurchaseStats = {
  /** Total monetary value of purchases. */
  cost: number;
  /** Total number of purchase transactions/orders. */
  purchase: number;
  /** Number of orders that have been shipped by suppliers. */
  shipped: number;
  /** Number of orders currently pending processing. */
  pending: number;
};

/**
 * General statistics regarding product diversity.
 */
export type ProductStats = {
  /** Total number of active suppliers. */
  suppliers: number;
  /** Total number of distinct product categories. */
  categories: number;
};

// -----------------------------------------------------------------------------------------------------------------------------
// Lists of Product
// -----------------------------------------------------------------------------------------------------------------------------

/**
 * Represents a product in the "Best Selling" dashboard widget.
 */
export type TopProduct = {
  /** The unique identifier for the product. */
  id: string;
  /** The name of the product. */
  name: string;
  /** Total number of units sold. */
  soldQuantity: number;
  /** Current remaining stock level. */
  remainingStock: number;
  /** The selling price per unit. */
  price: number;
};

/**
 * Represents a product in the "Low Stock Alert" dashboard widget.
 */
export type LowStockProduct = {
  /** The unique identifier for the product. */
  id: string;
  /** The name of the product. */
  name: string;
  /** Current critical stock level. */
  remainingStock: number;
  /** URL to the product thumbnail image. */
  image: string;
};

// -----------------------------------------------------------------------------------------------------------------------------
// Charts
// -----------------------------------------------------------------------------------------------------------------------------

/**
 * Combined dataset for the main Dashboard visualization graph.
 * Compares Sales, Purchases, and Order statuses over time.
 */
export type ChartData = {
  /** The time period label (e.g., "Mon", "Week 1"). */
  name: string;
  /** Value representing sales performance. */
  sales: number;
  /** Value representing purchase/procurement costs. */
  purchase: number;
  /** Count or value of orders placed. */
  ordered: number;
  /** Count or value of orders successfully delivered. */
  delivered: number;
};

// -----------------------------------------------------------------------------------------------------------------------------
// Dashboard Database Responses
// -----------------------------------------------------------------------------------------------------------------------------

/**
 * Raw database response format for calculating summary statistics.
 * Typically returned from Supabase RPC calls or aggregate queries.
 */
export type DashboardCardStats = {
  total_revenue: number;
  total_profit: number;
  total_cost: number;
  total_qty_sold: number;
};

// -----------------------------------------------------------------------------------------------------------------------------
// Main Dashboard Data
// -----------------------------------------------------------------------------------------------------------------------------

/**
 * The main container interface for the entire Dashboard page's data.
 * Used as the return type for the main data fetching function.
 */
export type DashboardData = {
  /** Sales summary statistics. */
  sales: SalesStats;
  /** Inventory status summary. */
  inventory: InventoryStats;
  /** Purchase/Procurement summary. */
  purchase: PurchaseStats;
  /** Product catalog statistics. */
  products: ProductStats;
  /** List of top-performing products. */
  bestSelling: TopProduct[];
  /** List of products requiring restocking. */
  lowStock: LowStockProduct[];
  /** Data points for the main dashboard chart. */
  charts: ChartData[];
  /** Money paid out to suppliers and others, and what is still owed to them. */
  payouts: {
    paidToday: number;
    paidThisMonth: number;
    stillToPay: number;
    openCount: number;
  };
  /** Running costs of the shop (rent, salaries, ...). */
  expenses: {
    allTime: number;
    thisMonth: number;
    today: number;
  };
};

// -----------------------------------------------------------------------------------------------------------------------------
// Stock
// -----------------------------------------------------------------------------------------------------------------------------

/**
 * Represents a critical stock alert for a specific product,
 * typically used for notification dropdowns when inventory is low.
 */
export interface StockAlert {
  /** The unique identifier of the product. */
  id: string;
  /** The display name of the product. */
  product_name: string;
  /** The current remaining quantity in stock. */
  amount_stock: number;
  /** The public URL of the product image (if available). */
  product_image: string | null;
}

/**
 * Summarized statistics regarding the incoming inventory for a specific product.
 * Used to track stock that has been ordered (purchase orders) but not yet fully received into the main inventory.
 */
export type StockStats = {
  /** The total quantity of units currently in 'Pending' status (ordered but not yet processed/shipped). */
  pendingStock: number;
  /** The total quantity of units currently in 'Shipped' status (in transit to the warehouse). */
  shippedStock: number;
};

// -----------------------------------------------------------------------------------------------------------------------------
// History
// -----------------------------------------------------------------------------------------------------------------------------

/**
 * Represents a single transaction record in the product's history log.
 * This combines data from both Purchase Orders (incoming) and Sales (outgoing).
 */
export interface HistoryItem {
  /** The unique display identifier for the transaction (e.g., PO code or Invoice ID). */
  id: string;
  /** The timestamp when the transaction occurred (ISO string). */
  date: string;
  /** The type of transaction: 'purchase' for restocking, 'sale' for selling to customers. */
  type: "purchase" | "sale";
  /** The number of units involved in the transaction. */
  quantity: number;
  /** The cost or price per single unit at the time of transaction. */
  price_per_unit: number;
  /** The total monetary value of the transaction line item (quantity * price). */
  total_price: number;
  /** The current status of the transaction (e.g., 'Completed', 'Pending', 'Shipped'). */
  status: string;
  /** The name of the counterparty involved (Supplier Name or Customer Name). */
  party_name: string;
}

/**
 * Represents the raw database structure returned when querying purchase history.
 * This reflects the nested join structure between `order_items`, `orders`, and `suppliers`.
 * Used internally to type-cast Supabase query results before mapping them to `HistoryItem`.
 */
export type PurchaseQueryRow = {
  /** The quantity purchased in this line item. */
  quantity: number;
  /** The cost per unit recorded at the time of purchase. */
  cost_per_item: number;
  /** The parent order details (joined relation). */
  order: {
    id: number;
    po_code: string | null;
    created_at: string;
    status: string;
    supplier: {
      supplier_name: string;
    } | null;
  } | null;
};

/**
 * Represents the raw database structure returned when querying sales history.
 * This reflects the nested join structure between `sales_items`, `sales`, and `customers`.
 * Used internally to type-cast Supabase query results before mapping them to `HistoryItem`.
 */
export type SaleQueryRow = {
  /** The quantity sold in this line item. */
  quantity: number;
  /** The price per unit recorded at the time of sale. */
  price_at_sale: number;
  /** The parent sale details (joined relation). */
  sale: {
    id: number;
    sale_date: string;
    invoice_code: string | null;
    customer: {
      name: string;
    } | null;
  } | null;
};
