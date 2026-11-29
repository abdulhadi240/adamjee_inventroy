"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import LabeledInput from "@/components/ui/LabeledInput";
import LabeledSelect from "@/components/ui/LabeledSelect";
import Modal from "@/components/ui/Modal";
import { getAllCategories } from "@/lib/actions/categories";
import { formatCurrency } from "@/lib/utils/formatters";
import { Category, ReplacementItem, SaleItem } from "@/lib/types";

/** A whole, non-negative rupee amount typed into a field, or null. */
function parseAmount(text: string): number | null {
  if (text.trim() === "") return null;
  const n = Number(text);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

let nextKey = 0;
const newKey = (prefix: string) => `${prefix}-${Date.now()}-${++nextKey}`;

interface ThirdPartyItemModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAdd: (item: SaleItem) => void;
}

/**
 * Sells something the shop does not stock, bought in from another seller for
 * this sale. Lives outside the sale <form>, so forms never nest.
 */
export function ThirdPartyItemModal({
  isOpen,
  onClose,
  onAdd,
}: ThirdPartyItemModalProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [cost, setCost] = useState("");
  const [price, setPrice] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setName("");
    setDescription("");
    setCost("");
    setPrice("");
  }, [isOpen]);

  // The sell price is what matters at the counter; the cost can be left out
  // (counted as zero) when it is not known yet
  const costKnown = cost.trim() !== "";
  const costValue = costKnown ? parseAmount(cost) : 0;
  const priceValue = parseAmount(price);
  const valid =
    description.trim() !== "" && costValue !== null && priceValue !== null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!valid || costValue === null || priceValue === null) return;
    onAdd({
      key: newKey("tp"),
      product_id: "",
      product_name: description.trim(),
      quantity: 1,
      sell_price: priceValue,
      list_price: priceValue,
      third_party: { name: name.trim(), cost: costValue },
    });
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Third-party item"
      description="Something you don't stock, bought from another seller for this sale."
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="third-party-form" disabled={!valid}>
            Add to cart
          </Button>
        </>
      }
    >
      <form
        id="third-party-form"
        onSubmit={submit}
        className="flex flex-col gap-4"
      >
        <LabeledInput
          id="tp_name"
          label="Third party name"
          placeholder="e.g., Hafeez Centre, Shop 12"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
        <LabeledInput
          id="tp_description"
          label="Description"
          placeholder="e.g., 8GB DDR4 RAM"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          required
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <LabeledInput
            id="tp_price"
            label="Sell price (Rs)"
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            placeholder="What the customer pays"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            required
          />
          <LabeledInput
            id="tp_cost"
            label="Cost (Rs, optional)"
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            placeholder="What you pay for it"
            value={cost}
            onChange={(e) => setCost(e.target.value)}
          />
        </div>
        <p className="text-xs text-muted">
          {costKnown && costValue !== null && priceValue !== null && (
            <>
              Profit on this item:{" "}
              <span
                className={`font-semibold ${
                  priceValue - costValue < 0 ? "text-rose-600" : "text-ink"
                }`}
              >
                {formatCurrency(priceValue - costValue)}
              </span>
              .{" "}
            </>
          )}
          You can still change the sell price and quantity in the cart.
        </p>
      </form>
    </Modal>
  );
}

interface ReplacementItemModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAdd: (item: ReplacementItem) => void;
}

/**
 * Records an item the customer hands over as part payment. On checkout it is
 * added to inventory and its value comes off what the customer pays.
 */
export function ReplacementItemModal({
  isOpen,
  onClose,
  onAdd,
}: ReplacementItemModalProps) {
  const [name, setName] = useState("");
  const [type, setType] = useState("");
  const [category, setCategory] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [value, setValue] = useState("");
  const [sellPrice, setSellPrice] = useState("");
  const [categories, setCategories] = useState<Category[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    setName("");
    setType("");
    setCategory("");
    setQuantity("1");
    setValue("");
    setSellPrice("");

    let cancelled = false;
    getAllCategories()
      .then((data) => {
        if (!cancelled) setCategories(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const qty = Number(quantity);
  const qtyValid = Number.isInteger(qty) && qty > 0;
  const unitValue = parseAmount(value);
  // Left empty, the resale price starts at the value given for it
  const resale = sellPrice.trim() === "" ? unitValue : parseAmount(sellPrice);
  const valid =
    name.trim() !== "" && qtyValid && unitValue !== null && resale !== null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!valid || unitValue === null || resale === null) return;
    onAdd({
      key: newKey("rp"),
      product_name: name.trim(),
      product_type: type.trim(),
      product_category: category,
      quantity: qty,
      value: unitValue,
      sell_price: resale,
    });
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Replacement item"
      description="An item the customer gives you as part payment. It is added to your inventory when the sale is saved."
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="replacement-form" disabled={!valid}>
            Add replacement
          </Button>
        </>
      }
    >
      <form
        id="replacement-form"
        onSubmit={submit}
        className="flex flex-col gap-4"
      >
        <LabeledInput
          id="rp_name"
          label="Item name"
          placeholder="e.g., Dell Latitude 5490"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
          required
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <LabeledInput
            id="rp_type"
            label="Type / model (optional)"
            placeholder="e.g., i5 8th gen, 8GB"
            value={type}
            onChange={(e) => setType(e.target.value)}
          />
          <LabeledSelect
            id="rp_category"
            label="Category (optional)"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">No category</option>
            {categories.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </LabeledSelect>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <LabeledInput
            id="rp_quantity"
            label="Quantity"
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            required
          />
          <LabeledInput
            id="rp_value"
            label="Value given (Rs)"
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            placeholder="Per unit"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            required
          />
          <LabeledInput
            id="rp_sell_price"
            label="Resale price (Rs)"
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            placeholder="Same as value"
            value={sellPrice}
            onChange={(e) => setSellPrice(e.target.value)}
          />
        </div>
        {unitValue !== null && qtyValid && (
          <p className="text-xs text-muted">
            <span className="font-semibold text-ink">
              {formatCurrency(unitValue * qty)}
            </span>{" "}
            comes off what the customer pays. The item goes into inventory with
            that as its cost price.
          </p>
        )}
      </form>
    </Modal>
  );
}
