"use client";

import { notify } from "@/components/ui/Dialog";
import {
  useState,
  useActionState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
  useTransition,
} from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeftRight,
  Minus,
  Plus,
  ShoppingCart,
  Store,
  Trash2,
} from "lucide-react";
import {
  ReplacementItemModal,
  ThirdPartyItemModal,
} from "@/components/features/sales/SaleExtras";
import { insertSale } from "@/lib/actions/sales";
import { addProductStock } from "@/lib/actions/products";
import { Button } from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import SearchableSelect from "@/components/ui/SearchableSelect";
import { CustomerFormModal } from "@/components/features/customers/AddCustomer";
import { ProductFormModal } from "@/components/features/inventory/AddProduct";
import { useQuickCreate } from "@/lib/hooks/use-quick-create";
import {
  formatCurrency,
  formatDisplayPhoneNumber,
} from "@/lib/utils/formatters";
import {
  FormState,
  ProductOption,
  CustomerOption,
  SupplierOption,
  Sale,
  SaleItem,
  ReplacementItem,
} from "@/lib/types";
import { PAYMENT_METHODS } from "@/lib/constants";
import DatePicker from "@/components/ui/DatePicker";
import { PaymentBadge } from "@/components/features/sales/SaleRow";
import SelectMenu from "@/components/ui/SelectMenu";
import { createBankAccount, getBankAccounts } from "@/lib/actions/banks";
import BundleContentsToggle, {
  countParts,
  useBundleContentsLookup,
} from "@/components/features/bundles/BundleContents";

const initialState: FormState = { success: false, message: "" };

/** Today's date as YYYY-MM-DD on the shop's own clock, not UTC. */
const today = () => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

/** One payment in the list shown while editing a sale. */
type PaymentRow = {
  key: string;
  date: string;
  amount: number;
  /** Cash, Card or Bank Transfer */
  method: string;
  /** The bank account it went into; unused for cash */
  bank: string;
};

/** How a new sale is being paid. */
type PayMode = "full" | "split" | "debt";

const PAY_MODES: { label: string; value: PayMode }[] = [
  { label: "Paid in full", value: "full" },
  { label: "Split / partial", value: "split" },
  { label: "Debt", value: "debt" },
];

const NEW_BANK = "__new_bank__";

let nextPaymentKey = 0;

// Cart columns from the sm breakpoint up: item, price, qty, amount, remove
const CART_COLS = "sm:grid-cols-[minmax(0,1fr)_7.5rem_6rem_6.5rem_2rem]";

/** "Rs 500 off" / "Rs 200 above" pill; nothing at the regular price. */
function PriceChangeBadge({
  listPrice,
  price,
}: {
  listPrice: number;
  price: number;
}) {
  if (price === listPrice) return null;
  const off = price < listPrice;
  return (
    <span
      className={`badge ring-1 ${
        off
          ? "bg-emerald-50 text-emerald-700 ring-emerald-100"
          : "bg-amber-50 text-amber-700 ring-amber-100"
      }`}
    >
      {formatCurrency(Math.abs(listPrice - price))} {off ? "off" : "above"}
    </span>
  );
}

interface AddSaleProps {
  products: ProductOption[];
  customers: CustomerOption[];
  suppliers?: SupplierOption[];
  onSaleChange: () => void;
  /** A sale to edit; opens the form filled in with it. */
  editSale?: Sale | null;
  /** Called when the form closes after editing. */
  onEditClose?: () => void;
}

/** Pill segmented control with a sliding highlight; mirrors value into a hidden input. */
function Segmented({
  name,
  label,
  options,
  value,
  onChange,
}: {
  name: string;
  label: string;
  options: { label: string; value: string }[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <p className="field-label">{label}</p>
      <input type="hidden" name={name} value={value} />
      <div className="flex flex-wrap gap-1 rounded-2xl border border-line bg-canvas/70 p-1">
        {options.map((o) => {
          const active = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              onClick={() => onChange(o.value)}
              className={`relative flex-1 cursor-pointer whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                active ? "text-white" : "text-muted hover:text-ink"
              }`}
            >
              {active && (
                <motion.span
                  layoutId={`seg-${name}`}
                  className="absolute inset-0 rounded-xl bg-navy-700"
                  transition={{ duration: 0.2, ease: "easeOut" }}
                />
              )}
              <span className="relative">{o.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function QtyStepper({
  value,
  max,
  onChange,
  size = "md",
}: {
  value: number;
  max: number;
  onChange: (v: number) => void;
  size?: "sm" | "md";
}) {
  const btn = `grid cursor-pointer place-items-center rounded-full text-ink transition-all hover:bg-navy-50 hover:text-navy-700 disabled:pointer-events-none disabled:opacity-30 ${
    size === "sm" ? "size-6" : "size-8"
  }`;
  return (
    <div
      className={`inline-flex items-center gap-1 rounded-full border border-line bg-white p-0.5 ${
        size === "sm" ? "" : "h-10.5"
      }`}
    >
      <button
        type="button"
        aria-label="Decrease quantity"
        className={btn}
        disabled={value <= 1}
        onClick={() => onChange(Math.max(1, value - 1))}
      >
        <Minus className="size-3.5" />
      </button>
      <span
        className={`min-w-7 text-center font-semibold tabular-nums ${
          size === "sm" ? "text-xs" : "text-sm"
        }`}
      >
        {value}
      </span>
      <button
        type="button"
        aria-label="Increase quantity"
        className={btn}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
      >
        <Plus className="size-3.5" />
      </button>
    </div>
  );
}

/**
 * Unit price field. Keeps what is being typed as text, so the field can be
 * cleared and retyped, and reports a number once it is a valid price.
 */
function PriceInput({
  value,
  onChange,
  label,
  size = "md",
  className = "",
}: {
  value: number;
  onChange: (v: number) => void;
  label: string;
  size?: "sm" | "md";
  className?: string;
}) {
  const [text, setText] = useState(String(value));

  // Follow changes made from outside (e.g. a different product was picked)
  useEffect(() => {
    setText((current) => (Number(current) === value ? current : String(value)));
  }, [value]);

  return (
    <div className={`relative ${className}`}>
      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-muted">
        Rs
      </span>
      <input
        type="number"
        inputMode="decimal"
        min={0}
        step={1}
        onWheel={(e) => e.currentTarget.blur()}
        aria-label={label}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const next = Number(e.target.value);
          if (e.target.value !== "" && Number.isFinite(next) && next >= 0) {
            // Prices are shown in whole rupees everywhere
            onChange(Math.round(next));
          }
        }}
        onBlur={() => setText(String(value))}
        onKeyDown={(e) => {
          // Enter must not submit the whole sale
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }}
        className={`field no-spinner w-full pl-8 text-right tabular-nums ${
          size === "sm" ? "rounded-lg py-1.5 text-[13px]" : ""
        }`}
      />
    </div>
  );
}

/**
 * "Add stock" shortcut for the selected product, so a sale is not blocked
 * when the shelf count in the app is behind the real one.
 */
function AddStockInline({
  productId,
  onAdded,
}: {
  productId: number;
  onAdded: (amountStock: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState("1");
  const [isSaving, startSaving] = useTransition();

  const amount = Number(qty);
  const valid = Number.isInteger(amount) && amount > 0;

  const save = () => {
    if (!valid || isSaving) return;
    startSaving(async () => {
      const result = await addProductStock(productId, amount);
      if (result.success && result.data) {
        onAdded(result.data.amount_stock);
        setOpen(false);
        setQty("1");
      } else {
        notify(result.message);
      }
    });
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="badge cursor-pointer bg-navy-700 text-white transition-colors hover:bg-navy-800"
      >
        <Plus className="size-3" strokeWidth={2.5} />
        Add stock
      </button>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      <input
        type="number"
        inputMode="numeric"
        min={1}
        step={1}
        autoFocus
        aria-label="Units to add to stock"
        value={qty}
        onChange={(e) => setQty(e.target.value)}
        onKeyDown={(e) => {
          // Enter must not submit the whole sale
          if (e.key === "Enter") {
            e.preventDefault();
            save();
          } else if (e.key === "Escape") {
            e.stopPropagation();
            setOpen(false);
          }
        }}
        className="field no-spinner w-16 rounded-lg px-2 py-1 text-center text-xs tabular-nums"
      />
      <button
        type="button"
        onClick={save}
        disabled={!valid || isSaving}
        className="badge cursor-pointer bg-navy-700 py-1 text-white transition-colors hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isSaving ? "Adding…" : "Add to stock"}
      </button>
      <button
        type="button"
        onClick={() => setOpen(false)}
        disabled={isSaving}
        className="badge cursor-pointer bg-white py-1 text-muted ring-1 ring-line hover:text-ink"
      >
        Cancel
      </button>
    </span>
  );
}

export default function AddSale({
  products: baseProducts = [],
  customers: baseCustomers = [],
  suppliers = [],
  onSaleChange,
  editSale = null,
  onEditClose,
}: AddSaleProps) {
  const isEdit = editSale !== null;
  // "Add new …" shortcuts in the pickers
  const customerQuick = useQuickCreate(baseCustomers);
  const productQuick = useQuickCreate(baseProducts);
  const customers = customerQuick.items;

  // Stock added from this form, shown at once without waiting for a reload
  const [stockOverrides, setStockOverrides] = useState<Record<string, number>>(
    {},
  );
  // Fresh server data already includes it
  useEffect(() => setStockOverrides({}), [baseProducts]);

  const products = useMemo(
    () =>
      productQuick.items.map((p) =>
        String(p.id) in stockOverrides
          ? { ...p, amount_stock: stockOverrides[String(p.id)] }
          : p,
      ),
    [productQuick.items, stockOverrides],
  );

  const [showForm, setShowForm] = useState(false);
  const [state, formAction, isPending] = useActionState(
    insertSale,
    initialState,
  );
  const formRef = useRef<HTMLFormElement>(null);

  const [items, setItems] = useState<SaleItem[]>([]);
  // Items the customer hands over as part payment
  const [replacements, setReplacements] = useState<ReplacementItem[]>([]);
  const [showThirdParty, setShowThirdParty] = useState(false);
  const [showReplacement, setShowReplacement] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(
    null,
  );
  const [saleDate, setSaleDate] = useState(today);
  const [paymentMethod, setPaymentMethod] = useState("Cash");
  // New sale only: paid in one go, split across methods / part-paid, or owed
  const [payMode, setPayMode] = useState<PayMode>("full");
  // The bank a paid-in-full sale went into, when it was not cash
  const [bankName, setBankName] = useState("");
  const [banks, setBanks] = useState<string[]>([]);
  // Which bank picker asked for a new account: "full" or a payment row's key
  const [bankTarget, setBankTarget] = useState<string | null>(null);
  const [newBankName, setNewBankName] = useState("");
  const [isAddingBank, startAddingBank] = useTransition();
  // Every payment: the full list when editing, or the parts of a split
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  // While editing: replacement items to take off the sale when it is saved
  const [removedTradeIns, setRemovedTradeIns] = useState<number[]>([]);

  // Lines sold out of a bundle are managed from the bundle page; here they
  // are shown and counted, but not changed
  const lockedItems = useMemo(
    () => (editSale?.items ?? []).filter((i) => i.bundle_component_id !== null),
    [editSale],
  );
  const lockedTotal = lockedItems.reduce(
    (acc, i) => acc + i.quantity * Number(i.price_at_sale),
    0,
  );

  // Units this sale already holds; they count as available while editing it
  const heldQty = useMemo(() => {
    const held: Record<string, number> = {};
    for (const item of editSale?.items ?? []) {
      if (item.product_id === null || item.bundle_component_id !== null)
        continue;
      const id = String(item.product_id);
      held[id] = (held[id] ?? 0) + item.quantity;
    }
    return held;
  }, [editSale]);

  const [tempProductId, setTempProductId] = useState<string | null>(null);
  const [tempQty, setTempQty] = useState(1);
  const [tempPrice, setTempPrice] = useState(0);
  const [itemFormKey, setItemFormKey] = useState(0);
  const [itemError, setItemError] = useState<string | null>(null);

  const processedStateRef = useRef(initialState);

  // A third-party item is bought in to order, so stock does not limit it
  const maxQtyOf = (item: SaleItem) =>
    item.third_party
      ? 999
      : (products.find((p) => String(p.id) === item.product_id)?.amount_stock ??
          0) + (heldQty[item.product_id] ?? 0);

  const customerOptions = (customers || []).map((c) => ({
    id: String(c.id),
    main_text: c.name,
    secondary_text: formatDisplayPhoneNumber(c.contact_number),
  }));

  const bundleOf = useBundleContentsLookup();

  const productOptions = (products || []).map((p) => {
    const bundle = bundleOf(p.id);
    const parts = bundle ? countParts(bundle) : 0;
    return {
      id: String(p.id),
      main_text: p.product_name,
      secondary_text: `${
        bundle
          ? `${bundle.bundle_type} bundle · ${parts} ${
              parts === 1 ? "part" : "parts"
            } · `
          : ""
      }${p.amount_stock} in stock · ${formatCurrency(p.sell_price)}`,
    };
  });

  const tempProduct = products.find((p) => String(p.id) === tempProductId);
  const alreadyInCart =
    items.find((i) => i.product_id === tempProductId)?.quantity ?? 0;
  const tempMax = tempProduct
    ? Math.max(
        tempProduct.amount_stock +
          (heldQty[String(tempProduct.id)] ?? 0) -
          alreadyInCart,
        0,
      )
    : 1;

  const totalAmount =
    lockedTotal +
    items.reduce((acc, item) => acc + item.quantity * item.sell_price, 0);
  const totalUnits = items.reduce((acc, item) => acc + item.quantity, 0);
  // Paid in goods rather than money
  // An existing sale keeps the replacement it had, minus any being removed
  const keptTradeIns = (editSale?.trade_ins ?? []).filter(
    (t) => !removedTradeIns.includes(t.id),
  );
  const replacementTotal = isEdit
    ? keptTradeIns.reduce(
        (acc, t) => acc + t.quantity * Number(t.unit_value),
        0,
      )
    : replacements.reduce((acc, r) => acc + r.quantity * r.value, 0);
  const amountDue = totalAmount - replacementTotal;
  const due = Math.max(amountDue, 0);

  // An existing sale and a split payment are both a list of payments
  const usesList = isEdit || payMode === "split";
  const received = usesList
    ? payments.reduce((acc, p) => acc + p.amount, 0)
    : payMode === "full"
      ? due
      : 0;
  const balance = due - received;
  const overpaid = received > due;
  const derivedStatus =
    received >= due ? "Paid" : received > 0 ? "Partial" : "Debt";

  const paymentsPayload = usesList
    ? payments
        .filter((p) => p.amount > 0)
        .map((p) => ({
          amount: p.amount,
          // A new sale's payments are all received on the day of the sale
          paid_on: isEdit ? p.date : saleDate,
          method: p.method,
          bank: p.method === "Cash" ? "" : p.bank,
        }))
    : [];

  const updatePayment = (key: string, patch: Partial<PaymentRow>) =>
    setPayments((prev) =>
      prev.map((p) => (p.key === key ? { ...p, ...patch } : p)),
    );

  const newPayment = (amount: number, method = "Cash"): PaymentRow => ({
    key: `pay-${++nextPaymentKey}`,
    date: today(),
    amount,
    method,
    bank: method === "Cash" ? "" : (banks[0] ?? ""),
  });

  /** Half in cash, half by bank transfer. */
  const splitInHalf = () => {
    const half = Math.ceil(due / 2);
    setPayments([
      newPayment(half, "Cash"),
      newPayment(due - half, "Bank Transfer"),
    ]);
  };

  const changePayMode = (mode: string) => {
    setPayMode(mode as PayMode);
    // Start a split from the usual case: half cash, half transfer
    if (mode === "split" && payments.length === 0) splitInHalf();
  };

  const bankOptions = (current: string) => [
    ...[...new Set([...banks, ...(current ? [current] : [])])].map((name) => ({
      value: name,
      label: name,
    })),
    { value: NEW_BANK, label: "+ Add bank account…" },
  ];

  /** Sets the bank on the paid-in-full choice or on one payment row. */
  const assignBank = (target: string, name: string) => {
    if (target === "full") setBankName(name);
    else updatePayment(target, { bank: name });
  };

  const pickBank = (target: string) => (value: string) => {
    if (value === NEW_BANK) {
      setNewBankName("");
      setBankTarget(target);
    } else {
      assignBank(target, value);
    }
  };

  const saveNewBank = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const target = bankTarget;
    if (!target || !newBankName.trim() || isAddingBank) return;
    startAddingBank(async () => {
      const result = await createBankAccount(newBankName);
      if (result.success && result.data) {
        const name = result.data.name;
        setBanks((prev) =>
          [...new Set([...prev, name])].sort((a, b) => a.localeCompare(b)),
        );
        assignBank(target, name);
        setBankTarget(null);
      } else {
        notify(result.message);
      }
    });
  };
  const hasLines = items.length > 0 || lockedItems.length > 0;
  // What the cart would cost at each product's regular price
  const regularTotal = items.reduce(
    (acc, item) => acc + item.quantity * item.list_price,
    0,
  );

  const resetItemForm = () => {
    setTempProductId(null);
    setTempQty(1);
    setItemError(null);
    setItemFormKey((prev) => prev + 1);
  };

  const handleDiscard = useCallback(() => {
    formRef.current?.reset();
    setItems([]);
    setReplacements([]);
    setPayMode("full");
    setBankName("");
    setPayments([]);
    setRemovedTradeIns([]);
    setPaymentMethod("Cash");
    setSelectedCustomerId(null);
    setSaleDate(today());
    setTempProductId(null);
    setTempQty(1);
    setItemError(null);
    setItemFormKey((prev) => prev + 1);
    setShowForm(false);
    onEditClose?.();
  }, [onEditClose]);

  // The bank accounts to offer, fresh each time the form opens
  useEffect(() => {
    if (!showForm) return;
    let stale = false;
    getBankAccounts().then((data) => {
      if (!stale) setBanks(data.map((b) => b.name));
    });
    return () => {
      stale = true;
    };
  }, [showForm]);

  // Opening a sale for editing fills the form in with it
  const editId = editSale?.id ?? null;
  useEffect(() => {
    if (!editSale) return;
    let thirdPartyKey = 0;
    setItems(
      editSale.items
        .filter((i) => i.bundle_component_id === null)
        .map((i): SaleItem => {
          const price = Number(i.price_at_sale);
          if (i.product_id === null) {
            return {
              key: `tp-edit-${++thirdPartyKey}`,
              product_id: "",
              product_name: i.description ?? "Third-party item",
              quantity: i.quantity,
              sell_price: price,
              list_price: price,
              third_party: {
                name: i.third_party_name ?? "",
                cost: Number(i.cost_at_sale ?? 0),
              },
            };
          }
          const id = String(i.product_id);
          return {
            key: id,
            product_id: id,
            product_name: i.product?.product_name ?? "Product",
            quantity: i.quantity,
            sell_price: price,
            // Compare against today's regular price when the product still has one
            list_price: Number(
              baseProducts.find((p) => String(p.id) === id)?.sell_price ??
                price,
            ),
          };
        }),
    );
    setReplacements([]);
    setSelectedCustomerId(
      editSale.customer_id !== null ? String(editSale.customer_id) : null,
    );
    setSaleDate(
      editSale.sale_date
        ? new Date(editSale.sale_date).toISOString().split("T")[0]
        : today(),
    );
    // "Split" describes a whole sale; a single payment is never "Split"
    const saleMethod =
      editSale.payment_method && editSale.payment_method !== "Split"
        ? editSale.payment_method
        : "Cash";
    setPaymentMethod(saleMethod);
    setPayMode("full");
    setBankName("");
    setPayments(
      [...(editSale.payments ?? [])]
        .sort((a, b) => a.paid_on.localeCompare(b.paid_on) || a.id - b.id)
        .map((p) => ({
          key: `pay-${++nextPaymentKey}`,
          date: p.paid_on,
          amount: Number(p.amount),
          method: p.payment_method || saleMethod,
          bank: p.bank_name ?? "",
        })),
    );
    setRemovedTradeIns([]);
    setTempProductId(null);
    setTempQty(1);
    setItemError(null);
    setItemFormKey((prev) => prev + 1);
    setShowForm(true);
    // Only when a different sale is opened, not on every re-render of the list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId]);

  useEffect(() => {
    if (state !== processedStateRef.current && state.message) {
      processedStateRef.current = state;
      if (state.success) {
        handleDiscard();
        onSaleChange();
      } else {
        notify(state.message);
      }
    }
  }, [state, onSaleChange, handleDiscard]);

  const handleAddItem = () => {
    if (!tempProduct) return setItemError("Select a product first.");
    if (tempMax <= 0)
      return setItemError(
        `No more stock available for ${tempProduct.product_name}.`,
      );
    const qty = Math.min(tempQty, tempMax);

    setItems((prev) => {
      const existing = prev.find((i) => i.product_id === tempProductId);
      if (existing) {
        // Same product again: more units, at the price entered this time
        return prev.map((i) =>
          i.product_id === tempProductId
            ? { ...i, quantity: i.quantity + qty, sell_price: tempPrice }
            : i,
        );
      }
      return [
        ...prev,
        {
          key: String(tempProduct.id),
          product_id: String(tempProduct.id),
          product_name: tempProduct.product_name,
          quantity: qty,
          sell_price: tempPrice,
          list_price: Number(tempProduct.sell_price),
        },
      ];
    });
    resetItemForm();
  };

  const updateQty = (key: string, qty: number) =>
    setItems((prev) =>
      prev.map((i) => (i.key === key ? { ...i, quantity: qty } : i)),
    );

  const updatePrice = (key: string, price: number) =>
    setItems((prev) =>
      prev.map((i) => (i.key === key ? { ...i, sell_price: price } : i)),
    );

  /** Picks a product for the add row and starts from its regular price. */
  const selectTempProduct = (id: string | null, price?: number) => {
    setTempProductId(id);
    setTempQty(1);
    setTempPrice(
      price ??
        // Already in the cart: keep the price agreed there
        items.find((i) => i.product_id === id)?.sell_price ??
        Number(products.find((p) => String(p.id) === id)?.sell_price ?? 0),
    );
    setItemError(null);
  };

  const removeItem = (key: string) =>
    setItems((prev) => prev.filter((i) => i.key !== key));

  const removeReplacement = (key: string) =>
    setReplacements((prev) => prev.filter((r) => r.key !== key));

  // The price is the one charged in this sale, which may differ from the
  // product's regular sell price (e.g. a discount).
  const itemsPayload = items.map((item) =>
    item.third_party
      ? {
          product_id: "",
          quantity: String(item.quantity),
          price: String(item.sell_price),
          description: item.product_name,
          third_party_name: item.third_party.name,
          cost: String(item.third_party.cost),
        }
      : {
          product_id: item.product_id,
          quantity: String(item.quantity),
          price: String(item.sell_price),
        },
  );

  return (
    <>
      <Button onClick={() => setShowForm(true)}>
        <Plus className="size-4" />
        New sale
      </Button>

      <Modal
        isOpen={showForm}
        onClose={handleDiscard}
        size="lg"
        title={isEdit ? `Edit sale ${editSale.invoice_code}` : "New sale"}
        description={
          isEdit
            ? "Change the items, prices or payment. Stock is adjusted for you."
            : "Build the cart, then charge the customer."
        }
        footer={
          <>
            <Button type="button" variant="secondary" onClick={handleDiscard}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="sale-form"
              variant="primary"
              disabled={isPending || !hasLines || amountDue < 0 || overpaid}
            >
              {isPending
                ? "Processing…"
                : isEdit
                  ? "Save changes"
                  : received <= 0
                    ? "Save as debt"
                    : `Charge ${formatCurrency(received)}`}
            </Button>
          </>
        }
      >
        <form
          id="sale-form"
          ref={formRef}
          action={formAction}
          className="flex flex-col gap-5"
        >
          <input
            type="hidden"
            name="items"
            value={JSON.stringify(itemsPayload)}
          />
          <input
            type="hidden"
            name="replacements"
            value={JSON.stringify(replacements)}
          />
          {isEdit && <input type="hidden" name="sale_id" value={editSale.id} />}
          <input
            type="hidden"
            name="payments"
            value={JSON.stringify(paymentsPayload)}
          />
          <input
            type="hidden"
            name="pay_in_full"
            value={!isEdit && payMode === "full" ? "1" : "0"}
          />
          <input
            type="hidden"
            name="payment_method"
            value={usesList ? (payments[0]?.method ?? "Cash") : paymentMethod}
          />
          <input
            type="hidden"
            name="bank_name"
            value={
              !usesList && payMode === "full" && paymentMethod !== "Cash"
                ? bankName
                : ""
            }
          />
          <input
            type="hidden"
            name="remove_trade_ins"
            value={JSON.stringify(removedTradeIns)}
          />

          {/* Sale details */}
          <div className="grid gap-4 sm:grid-cols-2">
            <SearchableSelect
              label="Customer (optional)"
              name="customer_id"
              options={customerOptions}
              onSelect={setSelectedCustomerId}
              value={selectedCustomerId}
              placeholder="Walk-in customer"
              emptyText="No customers found."
              createLabel="customer"
              onCreateNew={customerQuick.open}
            />
            <DatePicker
              label="Date"
              name="sale_date"
              value={saleDate}
              onChange={setSaleDate}
              required
            />
          </div>

          {/* How the sale is paid */}
          <div className="rounded-2xl border border-line bg-canvas/60 p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-ink">Payment</p>
              <span className="flex items-center gap-2">
                {usesList && (
                  <span className="text-xs tabular-nums text-muted">
                    {formatCurrency(received)} of {formatCurrency(due)}
                  </span>
                )}
                <PaymentBadge status={derivedStatus} />
              </span>
            </div>

            {!isEdit && (
              <Segmented
                name="pay_mode"
                label="How is it paid?"
                options={PAY_MODES}
                value={payMode}
                onChange={changePayMode}
              />
            )}

            {/* One payment for the whole amount */}
            {!isEdit && payMode === "full" && (
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <Segmented
                  name="payment_method_choice"
                  label="Paid by"
                  options={PAYMENT_METHODS}
                  value={paymentMethod}
                  onChange={setPaymentMethod}
                />
                {paymentMethod !== "Cash" && (
                  <SelectMenu
                    id="sale_bank"
                    label="Bank account (optional)"
                    placeholder="Choose a bank…"
                    value={bankName}
                    onChange={pickBank("full")}
                    options={bankOptions(bankName)}
                    searchable={banks.length > 8}
                  />
                )}
              </div>
            )}

            {!isEdit && payMode === "debt" && (
              <p className="mt-3 text-xs text-muted">
                Nothing is received now. Record the payments later by editing
                the sale.
              </p>
            )}

            {/* Several payments: a split, a part payment, or a sale's history */}
            {usesList && (
              <div className={isEdit ? "" : "mt-3"}>
                {payments.length > 0 ? (
                  <ul className="flex flex-col gap-2">
                    {payments.map((payment, index) => (
                      <li
                        key={payment.key}
                        className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white px-3 py-2"
                      >
                        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-canvas text-[11px] font-bold tabular-nums text-muted">
                          {index + 1}
                        </span>
                        {isEdit && (
                          <div className="w-36">
                            <DatePicker
                              variant="compact"
                              aria-label={`Date of payment ${index + 1}`}
                              value={payment.date}
                              onChange={(date) =>
                                updatePayment(payment.key, { date })
                              }
                            />
                          </div>
                        )}
                        <PriceInput
                          size="sm"
                          label={`Amount of payment ${index + 1}`}
                          value={payment.amount}
                          onChange={(amount) =>
                            updatePayment(payment.key, { amount })
                          }
                          className="w-32"
                        />
                        <div className="w-36">
                          <SelectMenu
                            id={`pay-method-${payment.key}`}
                            label={`Method of payment ${index + 1}`}
                            hideLabel
                            size="sm"
                            value={payment.method}
                            onChange={(method) =>
                              updatePayment(payment.key, {
                                method,
                                bank:
                                  method === "Cash"
                                    ? ""
                                    : payment.bank || (banks[0] ?? ""),
                              })
                            }
                            options={PAYMENT_METHODS}
                          />
                        </div>
                        {payment.method !== "Cash" && (
                          <div className="min-w-36 flex-1">
                            <SelectMenu
                              id={`pay-bank-${payment.key}`}
                              label={`Bank account for payment ${index + 1}`}
                              hideLabel
                              size="sm"
                              placeholder="Bank account…"
                              value={payment.bank}
                              onChange={pickBank(payment.key)}
                              options={bankOptions(payment.bank)}
                              searchable={banks.length > 8}
                            />
                          </div>
                        )}
                        <button
                          type="button"
                          aria-label={`Remove payment ${index + 1}`}
                          onClick={() =>
                            setPayments((prev) =>
                              prev.filter((p) => p.key !== payment.key),
                            )
                          }
                          className="ml-auto grid size-8 cursor-pointer place-items-center rounded-full text-muted transition-colors hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-xl border border-dashed border-line bg-white px-3 py-3 text-xs text-muted">
                    {isEdit
                      ? "Nothing has been received for this sale yet."
                      : "No payments yet. Add one, or split the amount in half."}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={balance <= 0}
                    title={balance <= 0 ? "Nothing is owed" : undefined}
                    onClick={() =>
                      setPayments((prev) => [
                        ...prev,
                        newPayment(Math.max(balance, 0)),
                      ])
                    }
                  >
                    <Plus className="size-3.5" />
                    Add payment
                  </Button>
                  {!isEdit && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={due <= 0}
                      onClick={splitInHalf}
                    >
                      Half cash, half transfer
                    </Button>
                  )}
                  <p
                    className={`ml-auto text-sm font-semibold tabular-nums ${
                      overpaid
                        ? "text-rose-600"
                        : balance > 0
                          ? "text-amber-700"
                          : "text-emerald-700"
                    }`}
                  >
                    {overpaid
                      ? `${formatCurrency(received - due)} too much`
                      : balance > 0
                        ? `${formatCurrency(balance)} still owed`
                        : "Paid in full"}
                  </p>
                </div>
                <p className="mt-2 text-xs text-muted">
                  {overpaid
                    ? "The payments add up to more than the sale. Lower or remove one before saving."
                    : isEdit
                      ? "Each payment counts toward the sales of the day it was received. A new payment starts at today with the amount still owed."
                      : "Use one line per method, for example part cash and part bank transfer. Anything not covered is saved as owed."}
                </p>
              </div>
            )}
          </div>

          {/* Add to cart */}
          <div className="rounded-2xl border border-line bg-canvas/60 p-4">
            <SearchableSelect
              key={itemFormKey}
              label="Product"
              name="temp_product"
              options={productOptions}
              onSelect={(id) => selectTempProduct(id)}
              value={tempProductId}
              placeholder="Search products…"
              emptyText="No products found."
              createLabel="product"
              onCreateNew={productQuick.open}
            />

            <AnimatePresence initial={false}>
              {tempProduct && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.18 }}
                  // Negative margin + inner padding leave room for focus rings,
                  // which the clipping needed for the height animation would cut
                  className="-mx-1.5 overflow-hidden"
                >
                  <div className="px-1.5 pb-1">
                    <div className="mt-4 border-t border-line pt-3.5">
                      {/* Facts about the selected product */}
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted">
                          <span>
                            Regular price{" "}
                            <span className="font-semibold tabular-nums text-ink">
                              {formatCurrency(tempProduct.sell_price)}
                            </span>
                          </span>
                          <span className="h-3 w-px bg-line" aria-hidden />
                          <span
                            className={
                              tempMax > 0
                                ? "font-semibold text-ink"
                                : "font-semibold text-rose-600"
                            }
                          >
                            {tempMax > 0
                              ? `${tempMax} in stock`
                              : "Out of stock"}
                          </span>
                          <PriceChangeBadge
                            listPrice={Number(tempProduct.sell_price)}
                            price={tempPrice}
                          />
                        </div>
                        <AddStockInline
                          key={tempProductId ?? "none"}
                          productId={Number(tempProduct.id)}
                          onAdded={(stock) => {
                            setStockOverrides((prev) => ({
                              ...prev,
                              [String(tempProduct.id)]: stock,
                            }));
                            setItemError(null);
                          }}
                        />
                      </div>

                      {tempMax > 0 ? (
                        <div className="mt-3.5 grid grid-cols-2 items-end gap-3 sm:grid-cols-[9rem_auto_minmax(0,1fr)_auto]">
                          <div>
                            <p className="field-label">Price each</p>
                            <PriceInput
                              key={tempProductId ?? "none"}
                              label="Price each"
                              value={tempPrice}
                              onChange={setTempPrice}
                            />
                          </div>
                          <div>
                            <p className="field-label">Quantity</p>
                            <QtyStepper
                              value={tempQty}
                              max={tempMax}
                              onChange={setTempQty}
                            />
                          </div>
                          <div className="sm:text-right">
                            <p className="field-label">Line total</p>
                            <p className="flex h-10.5 items-center text-base font-semibold tabular-nums text-ink sm:justify-end">
                              {formatCurrency(
                                tempPrice * Math.min(tempQty, tempMax),
                              )}
                            </p>
                          </div>
                          <Button
                            type="button"
                            variant="primary"
                            onClick={handleAddItem}
                            className="h-10.5 justify-self-end"
                          >
                            <Plus className="size-4" />
                            Add to cart
                          </Button>
                        </div>
                      ) : (
                        <p className="mt-3.5 rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 ring-1 ring-rose-100">
                          {alreadyInCart > 0
                            ? "Every unit in stock is already in the cart."
                            : "There are no units left to sell."}{" "}
                          Use <span className="font-semibold">Add stock</span>{" "}
                          to put more in.
                        </p>
                      )}

                      {/* Parts inside the selected product, when it is a bundle */}
                      <BundleContentsToggle
                        key={tempProductId ?? "none"}
                        productId={tempProductId}
                        className="mt-3"
                        hideLink
                      />
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {itemError && (
              <p
                role="alert"
                className="mt-2 text-xs font-medium text-rose-600"
              >
                {itemError}
              </p>
            )}

            {/* Not selling from inventory */}
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3.5">
              <span className="mr-1 text-xs text-muted">Or add:</span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setShowThirdParty(true)}
              >
                <Store className="size-3.5" />
                Third-party item
              </Button>
              {!isEdit && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowReplacement(true)}
                >
                  <ArrowLeftRight className="size-3.5" />
                  Replacement from customer
                </Button>
              )}
            </div>
          </div>

          {/* Cart */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-semibold text-ink">Cart</p>
              {items.length > 0 && (
                <span className="badge bg-navy-50 text-navy-700">
                  {totalUnits} {totalUnits === 1 ? "unit" : "units"}
                </span>
              )}
            </div>

            {items.length > 0 && (
              <div className="overflow-hidden rounded-xl border border-line bg-white">
                <div
                  className={`hidden gap-x-3 border-b border-line bg-canvas/60 px-3.5 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted sm:grid ${CART_COLS}`}
                >
                  <span>Item</span>
                  <span className="text-right">Price each</span>
                  <span className="text-center">Qty</span>
                  <span className="text-right">Amount</span>
                  <span />
                </div>
                <ul className="divide-y divide-line">
                  <AnimatePresence initial={false}>
                    {items.map((item) => (
                      <motion.li
                        key={item.key}
                        layout="position"
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, transition: { duration: 0.15 } }}
                        className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-3.5 py-3 ${CART_COLS}`}
                      >
                        <div className="col-span-2 min-w-0 sm:col-span-1">
                          <p className="truncate text-sm font-medium text-ink">
                            {item.product_name}
                          </p>
                          {item.third_party && (
                            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                              <span className="badge bg-amber-50 text-amber-700 ring-1 ring-amber-100">
                                <Store className="size-3" />
                                Third party
                              </span>
                              <span className="truncate">
                                {item.third_party.name
                                  ? `${item.third_party.name} · `
                                  : ""}
                                cost {formatCurrency(item.third_party.cost)}
                              </span>
                            </p>
                          )}
                          {!item.third_party &&
                            item.sell_price !== item.list_price && (
                              <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                                <span className="line-through">
                                  {formatCurrency(item.list_price)}
                                </span>
                                <PriceChangeBadge
                                  listPrice={item.list_price}
                                  price={item.sell_price}
                                />
                              </p>
                            )}
                        </div>
                        <PriceInput
                          size="sm"
                          label={`Price each for ${item.product_name}`}
                          value={item.sell_price}
                          onChange={(p) => updatePrice(item.key, p)}
                        />
                        <div className="flex justify-center">
                          <QtyStepper
                            size="sm"
                            value={item.quantity}
                            max={maxQtyOf(item)}
                            onChange={(q) => updateQty(item.key, q)}
                          />
                        </div>
                        <span className="text-sm font-semibold tabular-nums text-ink sm:text-right">
                          {formatCurrency(item.sell_price * item.quantity)}
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove ${item.product_name}`}
                          onClick={() => removeItem(item.key)}
                          className="grid size-8 cursor-pointer place-items-center justify-self-end rounded-full text-muted transition-colors hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                        <BundleContentsToggle
                          productId={item.product_id}
                          className="col-span-full"
                          hideLink
                        />
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>
              </div>
            )}

            {items.length === 0 && (
              <div className="flex flex-col items-center rounded-xl border border-dashed border-line py-7 text-center">
                <ShoppingCart className="mb-1.5 size-5 text-navy-200" />
                <p className="text-xs text-muted">
                  The cart is empty. Add a product above.
                </p>
              </div>
            )}
          </div>

          {/* Parts of the sale that are not changed from this form */}
          {isEdit &&
            (lockedItems.length > 0 ||
              (editSale.trade_ins ?? []).length > 0) && (
              <div>
                <p className="mb-2 text-sm font-semibold text-ink">
                  Also on this sale
                </p>
                <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-canvas/60">
                  {lockedItems.map((item, index) => (
                    <li
                      key={`locked-${index}`}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">
                          {item.product?.product_name ?? "Bundle part"}
                        </p>
                        <p className="text-xs text-muted">
                          {item.quantity} × {formatCurrency(item.price_at_sale)}{" "}
                          · sold out of a bundle; change it from the bundle page
                        </p>
                      </div>
                      <span className="text-sm font-semibold tabular-nums text-ink">
                        {formatCurrency(
                          item.quantity * Number(item.price_at_sale),
                        )}
                      </span>
                    </li>
                  ))}
                  {(editSale.trade_ins ?? []).map((t) => {
                    const removed = removedTradeIns.includes(t.id);
                    return (
                      <li
                        key={`trade-in-${t.id}`}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <p
                            className={`truncate text-sm font-medium ${
                              removed ? "text-muted line-through" : "text-ink"
                            }`}
                          >
                            {t.product_name}
                          </p>
                          <p className="text-xs text-muted">
                            {removed
                              ? "Replacement will be removed, and taken out of your inventory, when you save"
                              : `${t.quantity} × ${formatCurrency(
                                  t.unit_value,
                                )} · replacement received from the customer`}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {!removed && (
                            <span className="text-sm font-semibold tabular-nums text-emerald-700">
                              −{" "}
                              {formatCurrency(
                                t.quantity * Number(t.unit_value),
                              )}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setRemovedTradeIns((prev) =>
                                removed
                                  ? prev.filter((id) => id !== t.id)
                                  : [...prev, t.id],
                              )
                            }
                            className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors ${
                              removed
                                ? "bg-white text-navy-700 ring-1 ring-line hover:bg-navy-50"
                                : "text-muted hover:bg-rose-50 hover:text-rose-600"
                            }`}
                          >
                            {removed ? (
                              "Undo"
                            ) : (
                              <>
                                <Trash2 className="size-3.5" />
                                Remove
                              </>
                            )}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

          {/* Items received from the customer as part payment */}
          {replacements.length > 0 && (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-semibold text-ink">
                  Replacement from customer
                </p>
                <span className="badge bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100">
                  − {formatCurrency(replacementTotal)}
                </span>
              </div>
              <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
                {replacements.map((r) => (
                  <li
                    key={r.key}
                    className="flex items-center gap-3 px-3.5 py-3"
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700">
                      <ArrowLeftRight className="size-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">
                        {r.product_name}
                      </p>
                      <p className="truncate text-xs text-muted">
                        {[r.product_type, r.product_category]
                          .filter(Boolean)
                          .join(" · ")}
                        {r.product_type || r.product_category ? " · " : ""}
                        {r.quantity} × {formatCurrency(r.value)} · resale{" "}
                        {formatCurrency(r.sell_price)}
                      </p>
                    </div>
                    <span className="text-sm font-semibold tabular-nums text-emerald-700">
                      − {formatCurrency(r.quantity * r.value)}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${r.product_name}`}
                      onClick={() => removeReplacement(r.key)}
                      className="grid size-8 cursor-pointer place-items-center rounded-full text-muted transition-colors hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-1.5 text-xs text-muted">
                Added to your inventory when the sale is saved.
              </p>
            </div>
          )}

          <div>
            <label htmlFor="notes" className="field-label">
              Notes (optional)
            </label>
            <textarea
              // Re-created per sale so the saved note shows when editing
              key={editId ?? "new"}
              id="notes"
              name="notes"
              defaultValue={editSale?.notes ?? ""}
              rows={2}
              placeholder="e.g., Warranty card handed over"
              className="field resize-none"
            />
          </div>

          {/* Sticky total */}
          <div className="sticky bottom-0 -mx-6 -mb-5 border-t border-line bg-white px-6 py-3">
            {totalAmount !== regularTotal && (
              <div className="mb-1.5 flex flex-col gap-0.5 text-xs text-muted">
                <div className="flex items-center justify-between">
                  <span>Regular price</span>
                  <span className="tabular-nums">
                    {formatCurrency(regularTotal)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>
                    {totalAmount < regularTotal ? "Discount" : "Added"}
                  </span>
                  <span
                    className={`font-medium tabular-nums ${
                      totalAmount < regularTotal
                        ? "text-emerald-700"
                        : "text-amber-700"
                    }`}
                  >
                    {totalAmount < regularTotal ? "− " : "+ "}
                    {formatCurrency(Math.abs(regularTotal - totalAmount))}
                  </span>
                </div>
              </div>
            )}
            {replacementTotal > 0 && (
              <div className="mb-1.5 flex flex-col gap-0.5 text-xs text-muted">
                <div className="flex items-center justify-between">
                  <span>Sale total</span>
                  <span className="tabular-nums">
                    {formatCurrency(totalAmount)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Replacement received</span>
                  <span className="font-medium tabular-nums text-emerald-700">
                    − {formatCurrency(replacementTotal)}
                  </span>
                </div>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-ink">
                {replacementTotal > 0 ? "Customer pays" : "Total"}
              </span>
              <motion.span
                key={amountDue}
                initial={{ opacity: 0.5 }}
                animate={{ opacity: 1 }}
                className={`text-xl font-semibold tabular-nums ${
                  amountDue < 0 ? "text-rose-600" : "text-navy-800"
                }`}
              >
                {formatCurrency(Math.max(amountDue, 0))}
              </motion.span>
            </div>
            {amountDue > 0 && balance > 0 && (
              <div className="mt-1 flex flex-col gap-0.5 text-xs">
                <div className="flex items-center justify-between text-muted">
                  <span>{isEdit ? "Received so far" : "Received now"}</span>
                  <span className="tabular-nums">
                    {formatCurrency(received)}
                  </span>
                </div>
                <div className="flex items-center justify-between font-medium text-amber-700">
                  <span>Still owed</span>
                  <span className="tabular-nums">
                    {formatCurrency(balance)}
                  </span>
                </div>
              </div>
            )}
            {amountDue < 0 && (
              <p
                role="alert"
                className="mt-1 text-xs font-medium text-rose-600"
              >
                {isEdit
                  ? "The total can't be less than the replacement received on this sale. Add to the cart, or remove the replacement."
                  : "The replacement is worth more than the sale. Lower its value or add more to the cart."}
              </p>
            )}
          </div>
        </form>
      </Modal>

      {/* Quick-add popups, outside the sale <form> so forms never nest */}
      <Modal
        isOpen={bankTarget !== null}
        onClose={() => setBankTarget(null)}
        title="Add bank account"
        description="Just a name, so you can pick it when a payment comes in."
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setBankTarget(null)}
              disabled={isAddingBank}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="bank-form"
              disabled={!newBankName.trim() || isAddingBank}
            >
              {isAddingBank ? "Adding…" : "Add bank"}
            </Button>
          </>
        }
      >
        <form id="bank-form" onSubmit={saveNewBank}>
          <label htmlFor="new_bank_name" className="field-label">
            Bank account name
          </label>
          <input
            id="new_bank_name"
            value={newBankName}
            onChange={(e) => setNewBankName(e.target.value)}
            placeholder="e.g., Meezan Bank"
            autoFocus
            className="field"
          />
        </form>
      </Modal>
      <ThirdPartyItemModal
        isOpen={showThirdParty}
        onClose={() => setShowThirdParty(false)}
        onAdd={(item) => setItems((prev) => [...prev, item])}
      />
      <ReplacementItemModal
        isOpen={showReplacement}
        onClose={() => setShowReplacement(false)}
        onAdd={(item) => setReplacements((prev) => [...prev, item])}
      />
      <CustomerFormModal
        isOpen={customerQuick.isOpen}
        onClose={customerQuick.close}
        defaultName={customerQuick.draft}
        onCreated={(customer) => {
          customerQuick.add(customer);
          setSelectedCustomerId(String(customer.id));
        }}
      />
      <ProductFormModal
        isOpen={productQuick.isOpen}
        onClose={productQuick.close}
        suppliers={suppliers}
        defaultName={productQuick.draft}
        onCreated={(product) => {
          productQuick.add(product);
          // Not in `products` until the next render, so pass its price along
          selectTempProduct(String(product.id), Number(product.sell_price));
        }}
      />
    </>
  );
}
