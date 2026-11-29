/** One line read off a bill photo, before the user has reviewed it. */
export type ExtractedBillItem = {
  /** Short item name as written, e.g. "T5150" or "AMD R9-350 2GB". */
  name: string;
  /** Specs or other detail written with the item, e.g. "E3-1245v5 + R9-350 2GB". */
  details: string;
  /** The heading the item was listed under, e.g. "Systems" or "Cards". */
  section: string;
  quantity: number;
  unit_cost: number;
  /** The line total as written on the bill, when there is one. */
  line_total: number | null;
  /** True when part of the line was hard to read. */
  uncertain: boolean;
  /** What was hard to read, for the user to check. Empty when nothing was. */
  note: string;
  /** True for a complete computer (desktop, workstation, laptop), not a part. */
  is_system: boolean;
  /** The parts named on a system's line, e.g. Processor "E3-1245v6". */
  components: { name: string; model: string }[];
};

/** Everything read off one bill photo. */
export type ExtractedBill = {
  bill_number: string | null;
  /** ISO date (YYYY-MM-DD) when the date could be read. */
  bill_date: string | null;
  supplier_name: string | null;
  /** The grand total written on the bill, when there is one. */
  written_total: number | null;
  items: ExtractedBillItem[];
};

/** One reviewed line, ready to be saved to inventory. */
export type BulkImportItem = {
  /** Existing product to restock, or null to create a new one. */
  product_id: number | null;
  product_name: string;
  product_type: string;
  product_category: string;
  quantity: number;
  buy_price: number;
  /** Null leaves an existing product's price alone (new products start at 0). */
  sell_price: number | null;
  /**
   * Supplier for this line. Left out, the import's default supplier is used;
   * null means "no supplier".
   */
  supplier_id?: number | null;
  /** URL of an uploaded product photo, when one was added. */
  product_image?: string;
  /**
   * Saves the line as bundles instead of a plain product: one bundle per
   * unit, each holding these parts, so parts can be sold out of a unit later.
   */
  bundle?: {
    /** Kind of unit, e.g. "PC" or "Laptop"; also becomes its category. */
    type: string;
    components: BulkImportComponent[];
  };
};

/** One part inside an imported bundle. */
export type BulkImportComponent = {
  /** Kind of part, e.g. "Processor". */
  name: string;
  /** The specific part, e.g. "E3-1245v6". */
  model: string;
  quantity: number;
  unit_cost: number;
};

/** Most bundles one import may create (each unit of a bundle line is one). */
export const MAX_IMPORT_BUNDLES = 300;

/** Largest photo accepted, after the browser has shrunk it. */
export const MAX_BILL_IMAGE_BYTES = 8 * 1024 * 1024;

export const BILL_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
] as const;

export type BillImageType = (typeof BILL_IMAGE_TYPES)[number];
