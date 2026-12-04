"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Boxes,
  Camera,
  Check,
  ChevronDown,
  ImagePlus,
  Loader2,
  Package,
  PackagePlus,
  Plus,
  ScanLine,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { notify } from "@/components/ui/Dialog";
import SelectMenu from "@/components/ui/SelectMenu";
import { AnimatedCard, PageHeader } from "@/components/ui/motion";
import { bulkImportProducts } from "@/lib/actions/bulk-import";
import { uploadProductImage } from "@/lib/actions/products";
import { formatCurrency } from "@/lib/utils/formatters";
import {
  BILL_IMAGE_TYPES,
  BillImageType,
  BulkImportItem,
  ExtractedBill,
  MAX_BILL_IMAGE_BYTES,
  MAX_IMPORT_BUNDLES,
} from "@/lib/bulk-import";

type ExistingProduct = {
  id: number;
  product_name: string;
  product_type: string;
  amount_stock: number;
  sell_price: number;
};

interface BulkImportProps {
  /** Standalone products a line can restock (bundles are left out). */
  products: ExistingProduct[];
  suppliers: { id: number; supplier_name: string }[];
  categories: string[];
  bundleTypes: string[];
  componentNames: string[];
}

/** How a line is saved. */
type Mode = "new" | "existing" | "bundle";

/** One part inside a bundle line. Numbers stay text while typed. */
type Part = {
  key: string;
  name: string;
  model: string;
  quantity: string;
  cost: string;
};

/** One line of the review list. Numbers stay text while typed. */
type Row = {
  key: string;
  name: string;
  type: string;
  quantity: string;
  cost: string;
  sell: string;
  mode: Mode;
  /** The existing product to restock, when mode is "existing". */
  target: string;
  category: string;
  /** "default" follows the import's supplier; otherwise "none" or an id. */
  supplier: string;
  bundleType: string;
  parts: Part[];
  /** Optional product photo, uploaded when the import is approved. */
  imageFile: File | null;
  imagePreview: string | null;
  /** The line total written on the bill, to check the arithmetic against. */
  writtenTotal: number | null;
  uncertain: boolean;
  note: string;
  open: boolean;
};

const NO_SUPPLIER = "none";
const DEFAULT_SUPPLIER = "default";
// Longest side sent to the reader; plenty for handwriting, small to upload
const MAX_BILL_SIDE = 2400;
// Product photos are thumbnails; small files also upload reliably
const MAX_PRODUCT_IMAGE_SIDE = 1000;

let nextKey = 0;
const newKey = (prefix: string) => `${prefix}-${++nextKey}`;

/** Letters and digits only, so "T-5150" and "t5150" compare equal. */
const normalize = (text: string) =>
  text.toLowerCase().replace(/[^a-z0-9]/g, "");

/** "CARDS" → "Cards", so headings read like category names. */
const titleCase = (text: string) =>
  text.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());

const parseAmount = (text: string): number | null => {
  if (text.trim() === "") return null;
  const n = Number(text);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** The existing product a line most likely restocks, if any. */
function findMatch(
  name: string,
  type: string,
  products: ExistingProduct[],
): ExistingProduct | null {
  const wanted = normalize(name);
  if (!wanted) return null;
  const sameName = products.filter((p) => normalize(p.product_name) === wanted);
  if (sameName.length === 0) return null;

  const wantedType = normalize(type);
  const sameType = sameName.filter(
    (p) => normalize(p.product_type) === wantedType,
  );
  if (sameType.length === 1) return sameType[0];
  // Same name but different specs is a different product, unless one side
  // simply has no specs recorded
  if (sameName.length === 1 && (!wantedType || !sameName[0].product_type)) {
    return sameName[0];
  }
  return null;
}

/** Shrinks a photo in the browser so uploads are quick; null if unreadable. */
async function shrinkImage(
  file: File,
  maxSide: number,
  name: string,
): Promise<File | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas
      .getContext("2d")
      ?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.9),
    );
    return blob ? new File([blob], name, { type: "image/jpeg" }) : null;
  } catch {
    return null;
  }
}

const blankPart = (): Part => ({
  key: newKey("part"),
  name: "",
  model: "",
  quantity: "1",
  cost: "",
});

/** A part row the user has not typed anything into yet. */
const isEmptyPart = (part: Part) => !part.name.trim() && !part.model.trim();

/** Label above a field inside a line. */
function FieldLabel({
  htmlFor,
  children,
}: {
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <label htmlFor={htmlFor} className="field-label">
      {children}
    </label>
  );
}

export default function BulkImport({
  products,
  suppliers,
  categories,
  bundleTypes,
  componentNames,
}: BulkImportProps) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);

  const [image, setImage] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isReading, setIsReading] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);

  const [bill, setBill] = useState<ExtractedBill | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [supplierId, setSupplierId] = useState(NO_SUPPLIER);
  const [isSaving, startSaving] = useTransition();

  // Free the preview when the photo changes or the page is left
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const productOptions = useMemo(
    () =>
      products.map((p) => ({
        value: String(p.id),
        label: p.product_type
          ? `${p.product_name} · ${p.product_type}`
          : p.product_name,
        hint: `${p.amount_stock} in stock`,
      })),
    [products],
  );

  const supplierOptions = useMemo(
    () => [
      { value: NO_SUPPLIER, label: "No supplier" },
      ...suppliers.map((s) => ({
        value: String(s.id),
        label: s.supplier_name,
      })),
    ],
    [suppliers],
  );

  const defaultSupplierName =
    suppliers.find((s) => String(s.id) === supplierId)?.supplier_name ??
    "no supplier";

  // Per-line supplier: follows the import's supplier unless one is picked
  const rowSupplierOptions = [
    {
      value: DEFAULT_SUPPLIER,
      label: `Same as import (${defaultSupplierName})`,
    },
    ...supplierOptions,
  ];

  /** Existing categories plus any new names read off the bill. */
  const categoryOptions = (current: string) => {
    const names = new Map(categories.map((c) => [c.toLowerCase(), c]));
    for (const name of [...rows.map((r) => r.category), current]) {
      const clean = name.trim();
      if (clean && !names.has(clean.toLowerCase())) {
        names.set(clean.toLowerCase(), clean);
      }
    }
    return [
      { value: "", label: "No category" },
      ...[...names.values()]
        .sort((a, b) => a.localeCompare(b))
        .map((name) => ({
          value: name,
          label: name,
          hint: categories.some((c) => c.toLowerCase() === name.toLowerCase())
            ? undefined
            : "new",
        })),
    ];
  };

  /* ---------------------------------------------------------- reading */

  const chooseFile = async (file: File | null | undefined) => {
    if (!file) return;
    setReadError(null);

    if (!file.type.startsWith("image/")) {
      setReadError("Choose a photo (JPG, PNG or WebP).");
      return;
    }

    // Phones produce large photos; a smaller copy reads just as well
    const shrunk = await shrinkImage(file, MAX_BILL_SIDE, "bill.jpg");
    const ready =
      shrunk ??
      (BILL_IMAGE_TYPES.includes(file.type as BillImageType) ? file : null);

    if (!ready) {
      setReadError(
        "This photo format can't be opened here. Save it as JPG or PNG and try again.",
      );
      return;
    }
    if (ready.size > MAX_BILL_IMAGE_BYTES) {
      setReadError("That photo is too large. Use one under 8 MB.");
      return;
    }

    setImage(ready);
    setPreviewUrl(URL.createObjectURL(ready));
  };

  const readBill = async () => {
    if (!image || isReading) return;
    setIsReading(true);
    setReadError(null);

    try {
      const body = new FormData();
      body.append("image", image);
      const res = await fetch("/api/bulk-import", { method: "POST", body });
      const json = (await res.json().catch(() => null)) as {
        bill?: ExtractedBill;
        error?: string;
      } | null;

      if (!res.ok || !json?.bill) {
        setReadError(json?.error ?? "The bill could not be read. Try again.");
        return;
      }

      const read = json.bill;
      const known = new Map(categories.map((c) => [normalize(c), c]));
      const knownTypes = new Map(bundleTypes.map((t) => [normalize(t), t]));

      setRows(
        read.items.map((item) => {
          const match = item.is_system
            ? null
            : findMatch(item.name, item.details, products);
          const heading = item.section ? titleCase(item.section) : "";
          const offByArithmetic =
            item.line_total !== null &&
            Math.round(item.quantity * item.unit_cost) !==
              Math.round(item.line_total);
          const looksLikeLaptop = /laptop|notebook/i.test(
            `${item.name} ${item.details} ${item.section}`,
          );

          return {
            key: newKey("row"),
            name: item.name,
            type: item.details,
            quantity: String(item.quantity),
            cost: String(item.unit_cost),
            sell: "",
            // A complete computer is kept as a bundle of its parts
            mode: item.is_system ? "bundle" : match ? "existing" : "new",
            target: match ? String(match.id) : "",
            // Reuse an existing category's spelling when the heading matches one
            category: known.get(normalize(heading)) ?? heading,
            supplier: DEFAULT_SUPPLIER,
            bundleType:
              knownTypes.get(looksLikeLaptop ? "laptop" : "pc") ??
              (looksLikeLaptop ? "Laptop" : "PC"),
            parts: item.components.map((part) => ({
              key: newKey("part"),
              name: part.name,
              model: part.model,
              quantity: "1",
              cost: "",
            })),
            imageFile: null,
            imagePreview: null,
            writtenTotal: item.line_total,
            uncertain: item.uncertain,
            note: item.note,
            // Only lines that need a look start opened
            open: item.uncertain || offByArithmetic,
          };
        }),
      );

      // Pre-select the supplier when the name on the bill is one we know
      const billSupplier = normalize(read.supplier_name ?? "");
      const supplier = billSupplier
        ? suppliers.find((s) => normalize(s.supplier_name) === billSupplier)
        : undefined;
      setSupplierId(supplier ? String(supplier.id) : NO_SUPPLIER);
      setBill(read);
    } catch {
      setReadError(
        "Could not reach the server. Check the connection and try again.",
      );
    } finally {
      setIsReading(false);
    }
  };

  const startOver = () => {
    rows.forEach((r) => r.imagePreview && URL.revokeObjectURL(r.imagePreview));
    setBill(null);
    setRows([]);
    setImage(null);
    setPreviewUrl(null);
    setReadError(null);
    setSupplierId(NO_SUPPLIER);
    if (fileRef.current) fileRef.current.value = "";
  };

  /* ---------------------------------------------------------- editing */

  const updateRow = (key: string, patch: Partial<Row>) =>
    setRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, ...patch } : r)),
    );

  const removeRow = (key: string) =>
    setRows((prev) => {
      const row = prev.find((r) => r.key === key);
      if (row?.imagePreview) URL.revokeObjectURL(row.imagePreview);
      return prev.filter((r) => r.key !== key);
    });

  const addRow = () =>
    setRows((prev) => [
      ...prev,
      {
        key: newKey("row"),
        name: "",
        type: "",
        quantity: "1",
        cost: "",
        sell: "",
        mode: "new",
        target: "",
        category: prev[prev.length - 1]?.category ?? "",
        supplier: DEFAULT_SUPPLIER,
        bundleType: bundleTypes[0] ?? "PC",
        parts: [],
        imageFile: null,
        imagePreview: null,
        writtenTotal: null,
        uncertain: false,
        note: "",
        open: true,
      },
    ]);

  const updatePart = (rowKey: string, partKey: string, patch: Partial<Part>) =>
    setRows((prev) =>
      prev.map((r) =>
        r.key === rowKey
          ? {
              ...r,
              parts: r.parts.map((p) =>
                p.key === partKey ? { ...p, ...patch } : p,
              ),
            }
          : r,
      ),
    );

  const setRowImage = async (key: string, file: File | null | undefined) => {
    if (!file) return;
    const small = await shrinkImage(file, MAX_PRODUCT_IMAGE_SIDE, `${key}.jpg`);
    if (!small) {
      notify("That photo can't be opened here. Use a JPG or PNG.");
      return;
    }
    setRows((prev) =>
      prev.map((r) => {
        if (r.key !== key) return r;
        if (r.imagePreview) URL.revokeObjectURL(r.imagePreview);
        return {
          ...r,
          imageFile: small,
          imagePreview: URL.createObjectURL(small),
        };
      }),
    );
  };

  const clearRowImage = (key: string) =>
    setRows((prev) =>
      prev.map((r) => {
        if (r.key !== key) return r;
        if (r.imagePreview) URL.revokeObjectURL(r.imagePreview);
        return { ...r, imageFile: null, imagePreview: null };
      }),
    );

  /* ----------------------------------------------------------- checks */

  /** What stops a line from being saved, or null when it is ready. */
  const rowProblem = (row: Row): string | null => {
    if (!row.name.trim()) return "Add an item name.";
    const qty = Number(row.quantity);
    if (!Number.isInteger(qty) || qty <= 0)
      return "Quantity must be 1 or more.";
    if (parseAmount(row.cost) === null) return "Enter the cost for one unit.";
    if (row.sell.trim() !== "" && parseAmount(row.sell) === null)
      return "The sell price is not a valid amount.";
    if (row.mode === "existing" && !row.target)
      return "Choose the existing product to add this stock to.";
    if (row.mode === "bundle") {
      if (!row.bundleType.trim()) return "Give the bundle a type, e.g. PC.";
      for (const part of row.parts) {
        if (isEmptyPart(part)) continue;
        if (!part.name.trim())
          return "Every part needs a kind, e.g. Processor or RAM.";
        const partQty = Number(part.quantity);
        if (!Number.isInteger(partQty) || partQty <= 0)
          return `"${part.name.trim()}" needs a quantity of 1 or more.`;
        if (part.cost.trim() !== "" && parseAmount(part.cost) === null)
          return `"${part.name.trim()}" has an invalid cost.`;
      }
    }
    return null;
  };

  const lineTotal = (row: Row) =>
    (Number(row.quantity) || 0) * (parseAmount(row.cost) ?? 0);

  const totalOff = (row: Row) =>
    row.writtenTotal !== null &&
    Math.round(lineTotal(row)) !== Math.round(row.writtenTotal);

  const total = rows.reduce((sum, row) => sum + lineTotal(row), 0);
  const totalUnits = rows.reduce(
    (sum, row) => sum + (Number(row.quantity) || 0),
    0,
  );
  const invalidCount = rows.filter((row) => rowProblem(row) !== null).length;
  const checkCount = rows.filter(
    (row) => rowProblem(row) === null && (row.uncertain || totalOff(row)),
  ).length;
  const bundleUnits = rows
    .filter((row) => row.mode === "bundle")
    .reduce((sum, row) => sum + (Number(row.quantity) || 0), 0);
  const tooManyBundles = bundleUnits > MAX_IMPORT_BUNDLES;
  const totalsDiffer =
    bill?.written_total != null &&
    Math.round(total) !== Math.round(bill.written_total);
  const allOpen = rows.length > 0 && rows.every((r) => r.open);
  const canSave =
    rows.length > 0 && invalidCount === 0 && !tooManyBundles && !isSaving;

  /* ------------------------------------------------------------ saving */

  const save = () => {
    if (!canSave) return;

    startSaving(async () => {
      // Product photos go up first; the import itself is then all-or-nothing
      const imageUrls = new Map<string, string>();
      for (const row of rows) {
        if (!row.imageFile || row.mode === "existing") continue;
        const url = await uploadProductImage(row.imageFile).catch(() => null);
        if (!url) {
          notify(
            `The photo for "${row.name.trim()}" could not be uploaded. Remove it or try again.`,
          );
          return;
        }
        imageUrls.set(row.key, url);
      }

      const items: BulkImportItem[] = rows.map((row) => {
        const ownSupplier =
          row.mode !== "existing" && row.supplier !== DEFAULT_SUPPLIER
            ? {
                supplier_id:
                  row.supplier === NO_SUPPLIER ? null : Number(row.supplier),
              }
            : {};

        return {
          product_id: row.mode === "existing" ? Number(row.target) : null,
          product_name: row.name.trim(),
          product_type: row.type.trim(),
          product_category: row.category.trim(),
          quantity: Number(row.quantity),
          buy_price: parseAmount(row.cost) ?? 0,
          sell_price: parseAmount(row.sell),
          ...ownSupplier,
          ...(imageUrls.has(row.key) && {
            product_image: imageUrls.get(row.key),
          }),
          ...(row.mode === "bundle" && {
            bundle: {
              type: row.bundleType.trim(),
              components: row.parts
                .filter((part) => !isEmptyPart(part))
                .map((part) => ({
                  name: part.name.trim(),
                  model: part.model.trim(),
                  quantity: Number(part.quantity),
                  unit_cost: parseAmount(part.cost) ?? 0,
                })),
            },
          }),
        };
      });

      const result = await bulkImportProducts(
        items,
        supplierId === NO_SUPPLIER ? null : Number(supplierId),
      );
      if (result.success) {
        await notify(result.message, "success");
        router.push("/inventory");
        router.refresh();
      } else {
        notify(result.message);
      }
    });
  };

  const backLink = (
    <Link
      href="/inventory"
      className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition-colors hover:text-navy-600"
    >
      <ArrowLeft className="size-3.5" />
      Back to inventory
    </Link>
  );

  /* ============================================================ Step 1 */
  if (!bill) {
    return (
      <div>
        {backLink}
        <PageHeader
          title="Bulk import"
          description="Upload a photo of a purchase bill. The items are read off it for you to check before anything is saved."
        />

        <AnimatedCard className="mx-auto max-w-2xl">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => chooseFile(e.target.files?.[0])}
          />

          {previewUrl ? (
            <div className="flex flex-col gap-4">
              <div className="overflow-hidden rounded-xl border border-line bg-canvas">
                {/* A local preview of the chosen file; next/image adds nothing here */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="The bill to import"
                  className="mx-auto max-h-[55vh] w-auto object-contain"
                />
              </div>

              {isReading ? (
                <div className="flex items-center gap-3 rounded-xl bg-navy-50 px-4 py-3 text-sm text-navy-800">
                  <Loader2 className="size-4 shrink-0 animate-spin" />
                  <div>
                    <p className="font-semibold">Reading the bill…</p>
                    <p className="text-xs text-navy-700/80">
                      Handwriting takes a little while, usually under a minute.
                      Keep this page open.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => fileRef.current?.click()}
                  >
                    <ImagePlus className="size-4" />
                    Choose another photo
                  </Button>
                  <Button type="button" onClick={readBill}>
                    <ScanLine className="size-4" />
                    Read bill
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                chooseFile(e.dataTransfer.files?.[0]);
              }}
              className={`flex w-full cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-6 py-14 text-center transition-colors ${
                isDragging
                  ? "border-navy-500 bg-navy-50"
                  : "border-line bg-canvas/60 hover:border-navy-200 hover:bg-navy-50/60"
              }`}
            >
              <span className="grid size-12 place-items-center rounded-2xl bg-navy-50 text-navy-700">
                <Upload className="size-5" />
              </span>
              <span>
                <span className="block text-sm font-semibold text-ink">
                  Upload a photo of the bill
                </span>
                <span className="mt-1 block text-xs text-muted">
                  Click to choose a file, or drag one here. JPG, PNG or WebP.
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs text-muted">
                <Camera className="size-3.5" />
                On a phone you can take the photo directly.
              </span>
            </button>
          )}

          {readError && (
            <p
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 ring-1 ring-rose-100"
            >
              <AlertTriangle className="mt-px size-3.5 shrink-0" />
              {readError}
            </p>
          )}

          <ul className="mt-5 flex flex-col gap-1 border-t border-line pt-4 text-xs text-muted">
            <li>
              • Lay the page flat with every line and the right-hand quantities
              in view.
            </li>
            <li>
              • Good light and a sharp photo make handwriting much easier to
              read.
            </li>
            <li>• Nothing is added to inventory until you approve the list.</li>
          </ul>
        </AnimatedCard>
      </div>
    );
  }

  /* ============================================================ Step 2 */

  const modeOptions: { value: Mode; label: string; icon: typeof Package }[] = [
    { value: "new", label: "New product", icon: PackagePlus },
    { value: "existing", label: "Add to existing", icon: Package },
    { value: "bundle", label: "Bundle", icon: Boxes },
  ];

  const renderLine = (row: Row, index: number) => {
    const problem = rowProblem(row);
    const off = totalOff(row);
    const qty = Number(row.quantity) || 0;
    const existing =
      row.mode === "existing"
        ? products.find((p) => String(p.id) === row.target)
        : undefined;

    const warning =
      problem ??
      (off
        ? `The bill says ${formatCurrency(
            row.writtenTotal ?? 0,
          )} for this line, but quantity × cost gives ${formatCurrency(
            lineTotal(row),
          )}.`
        : row.uncertain
          ? row.note || "Part of this line was hard to read."
          : null);
    const tone = problem ? "rose" : off || row.uncertain ? "amber" : null;

    const savedAs =
      row.mode === "bundle"
        ? `${qty} ${qty === 1 ? "bundle" : "bundles"}`
        : row.mode === "existing"
          ? "Restock"
          : "New product";

    return (
      <li
        key={row.key}
        className={`overflow-hidden rounded-2xl border bg-white ${
          tone === "rose"
            ? "border-rose-200"
            : tone === "amber"
              ? "border-amber-200"
              : "border-line"
        }`}
      >
        {/* Summary: reads like one line of the bill */}
        <div className="flex items-center gap-3 px-4 py-3">
          <button
            type="button"
            aria-expanded={row.open}
            onClick={() => updateRow(row.key, { open: !row.open })}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
          >
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-canvas text-[11px] font-bold tabular-nums text-muted">
              {index + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="truncate text-sm font-semibold text-ink">
                  {row.name.trim() || "Untitled item"}
                </span>
                <span
                  className={`badge ring-1 ${
                    row.mode === "bundle"
                      ? "bg-navy-50 text-navy-700 ring-navy-100"
                      : row.mode === "existing"
                        ? "bg-emerald-50 text-emerald-700 ring-emerald-100"
                        : "bg-canvas text-muted ring-line"
                  }`}
                >
                  {savedAs}
                </span>
                {tone && (
                  <span
                    className={`badge ring-1 ${
                      tone === "rose"
                        ? "bg-rose-50 text-rose-600 ring-rose-100"
                        : "bg-amber-50 text-amber-700 ring-amber-100"
                    }`}
                  >
                    <AlertTriangle className="size-3" />
                    {tone === "rose" ? "Incomplete" : "Check"}
                  </span>
                )}
              </span>
              {row.type.trim() && (
                <span className="mt-0.5 block truncate text-xs text-muted">
                  {row.type}
                </span>
              )}
              {/* On a phone the totals sit under the name instead of beside it */}
              <span className="mt-0.5 block text-xs tabular-nums text-muted sm:hidden">
                {qty} × {formatCurrency(parseAmount(row.cost) ?? 0)} ={" "}
                <span className="font-semibold text-ink">
                  {formatCurrency(lineTotal(row))}
                </span>
              </span>
            </span>
            <span className="hidden shrink-0 text-right sm:block">
              <span className="block text-sm font-semibold tabular-nums text-ink">
                {formatCurrency(lineTotal(row))}
              </span>
              <span className="block text-xs tabular-nums text-muted">
                {qty} × {formatCurrency(parseAmount(row.cost) ?? 0)}
              </span>
            </span>
            <ChevronDown
              className={`size-4 shrink-0 text-muted transition-transform ${
                row.open ? "rotate-180" : ""
              }`}
            />
          </button>
          <button
            type="button"
            aria-label={`Remove line ${index + 1}`}
            onClick={() => removeRow(row.key)}
            className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-muted transition-colors hover:bg-rose-50 hover:text-rose-600"
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>

        {warning && (
          <p
            className={`flex items-start gap-1.5 px-4 pb-3 text-xs ${
              tone === "rose" ? "text-rose-600" : "text-amber-700"
            }`}
          >
            <AlertTriangle className="mt-px size-3.5 shrink-0" />
            {warning}
          </p>
        )}

        {row.open && (
          <div className="flex flex-col gap-5 border-t border-line bg-canvas/40 p-4">
            {/* What it is */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor={`name-${row.key}`}>Item name</FieldLabel>
                <input
                  id={`name-${row.key}`}
                  value={row.name}
                  onChange={(e) => updateRow(row.key, { name: e.target.value })}
                  placeholder="e.g., T5150"
                  className="field"
                />
              </div>
              <div>
                <FieldLabel htmlFor={`type-${row.key}`}>
                  Type / specs (optional)
                </FieldLabel>
                <input
                  id={`type-${row.key}`}
                  value={row.type}
                  onChange={(e) => updateRow(row.key, { type: e.target.value })}
                  placeholder="e.g., E3-1245v6 + R9-350 2GB"
                  className="field"
                />
              </div>
            </div>

            {/* How many, at what price */}
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <FieldLabel htmlFor={`qty-${row.key}`}>Quantity</FieldLabel>
                <input
                  id={`qty-${row.key}`}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  step={1}
                  value={row.quantity}
                  onChange={(e) =>
                    updateRow(row.key, { quantity: e.target.value })
                  }
                  onWheel={(e) => e.currentTarget.blur()}
                  className="field no-spinner tabular-nums"
                />
              </div>
              <div>
                <FieldLabel htmlFor={`cost-${row.key}`}>
                  Cost each (Rs)
                </FieldLabel>
                <input
                  id={`cost-${row.key}`}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  value={row.cost}
                  onChange={(e) => updateRow(row.key, { cost: e.target.value })}
                  onWheel={(e) => e.currentTarget.blur()}
                  className="field no-spinner tabular-nums"
                />
              </div>
              <div>
                <FieldLabel htmlFor={`sell-${row.key}`}>
                  Sell price (Rs, optional)
                </FieldLabel>
                <input
                  id={`sell-${row.key}`}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  value={row.sell}
                  onChange={(e) => updateRow(row.key, { sell: e.target.value })}
                  onWheel={(e) => e.currentTarget.blur()}
                  placeholder={
                    existing ? `Keep ${existing.sell_price}` : "Set later"
                  }
                  className="field no-spinner tabular-nums"
                />
              </div>
            </div>

            {/* How it is saved */}
            <div>
              <p className="field-label">Save as</p>
              <div
                role="group"
                aria-label="Save as"
                className="flex flex-wrap gap-1 rounded-2xl border border-line bg-white p-1"
              >
                {modeOptions.map((option) => {
                  const active = row.mode === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => updateRow(row.key, { mode: option.value })}
                      className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                        active
                          ? "bg-navy-700 text-white"
                          : "text-muted hover:bg-navy-50 hover:text-navy-700"
                      }`}
                    >
                      <option.icon className="size-3.5" />
                      {option.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-xs text-muted">
                {row.mode === "new" &&
                  `Creates one product with ${qty} in stock.`}
                {row.mode === "existing" &&
                  (existing
                    ? `Adds ${qty} to the ${existing.amount_stock} already in stock and updates its cost price.`
                    : "Adds this quantity to a product you already have.")}
                {row.mode === "bundle" &&
                  `Saves ${
                    qty === 1
                      ? "this unit as a bundle"
                      : `each of the ${qty} units as its own bundle`
                  }, so parts can be sold out of a single unit later.`}
              </p>
            </div>

            {row.mode === "existing" && (
              <SelectMenu
                id={`target-${row.key}`}
                label="Existing product"
                searchable
                searchPlaceholder="Search products…"
                placeholder="Choose a product…"
                value={row.target}
                onChange={(target) => updateRow(row.key, { target })}
                options={productOptions}
              />
            )}

            {row.mode !== "existing" && (
              <div className="grid gap-4 sm:grid-cols-2">
                {row.mode === "bundle" ? (
                  <div>
                    <FieldLabel htmlFor={`btype-${row.key}`}>
                      Bundle type
                    </FieldLabel>
                    <input
                      id={`btype-${row.key}`}
                      list="bulk-import-bundle-types"
                      value={row.bundleType}
                      onChange={(e) =>
                        updateRow(row.key, { bundleType: e.target.value })
                      }
                      placeholder="e.g., PC or Laptop"
                      className="field"
                    />
                  </div>
                ) : (
                  <SelectMenu
                    id={`category-${row.key}`}
                    label="Category (optional)"
                    searchable
                    searchPlaceholder="Search categories…"
                    value={row.category.trim()}
                    onChange={(category) => updateRow(row.key, { category })}
                    options={categoryOptions(row.category)}
                  />
                )}
                <SelectMenu
                  id={`supplier-${row.key}`}
                  label="Supplier (optional)"
                  searchable={rowSupplierOptions.length > 8}
                  value={row.supplier}
                  onChange={(supplier) => updateRow(row.key, { supplier })}
                  options={rowSupplierOptions}
                />
              </div>
            )}

            {/* The parts inside a bundle */}
            {row.mode === "bundle" && (
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-3">
                  <p className="text-xs font-semibold text-ink/80">
                    Parts inside (optional)
                  </p>
                  <span className="text-[11px] text-muted">
                    {row.parts.filter((p) => !isEmptyPart(p)).length} listed
                  </span>
                </div>
                <div className="overflow-hidden rounded-xl border border-line bg-white">
                  {row.parts.length > 0 && (
                    <div className="hidden grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_4.5rem_7rem_2rem] gap-2 border-b border-line bg-canvas/60 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted sm:grid">
                      <span>Part</span>
                      <span>Model</span>
                      <span className="text-right">Qty</span>
                      <span className="text-right">Cost each</span>
                      <span />
                    </div>
                  )}
                  <ul className="divide-y divide-line">
                    {row.parts.map((part, partIndex) => (
                      <li
                        key={part.key}
                        className="grid grid-cols-2 items-center gap-2 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_4.5rem_7rem_2rem]"
                      >
                        <input
                          aria-label={`Part ${partIndex + 1} kind`}
                          list="bulk-import-component-names"
                          value={part.name}
                          onChange={(e) =>
                            updatePart(row.key, part.key, {
                              name: e.target.value,
                            })
                          }
                          placeholder="e.g., Processor"
                          className="field rounded-lg px-2.5 py-1.5 text-[13px]"
                        />
                        <input
                          aria-label={`Part ${partIndex + 1} model`}
                          value={part.model}
                          onChange={(e) =>
                            updatePart(row.key, part.key, {
                              model: e.target.value,
                            })
                          }
                          placeholder="e.g., E3-1245v6"
                          className="field rounded-lg px-2.5 py-1.5 text-[13px]"
                        />
                        <input
                          aria-label={`Part ${partIndex + 1} quantity`}
                          type="number"
                          inputMode="numeric"
                          min={1}
                          step={1}
                          value={part.quantity}
                          onChange={(e) =>
                            updatePart(row.key, part.key, {
                              quantity: e.target.value,
                            })
                          }
                          onWheel={(e) => e.currentTarget.blur()}
                          className="field no-spinner rounded-lg px-2.5 py-1.5 text-right text-[13px] tabular-nums"
                        />
                        <input
                          aria-label={`Part ${partIndex + 1} cost each`}
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="any"
                          value={part.cost}
                          onChange={(e) =>
                            updatePart(row.key, part.key, {
                              cost: e.target.value,
                            })
                          }
                          onWheel={(e) => e.currentTarget.blur()}
                          placeholder="Optional"
                          className="field no-spinner rounded-lg px-2.5 py-1.5 text-right text-[13px] tabular-nums"
                        />
                        <button
                          type="button"
                          aria-label={`Remove part ${partIndex + 1}`}
                          onClick={() =>
                            updateRow(row.key, {
                              parts: row.parts.filter(
                                (p) => p.key !== part.key,
                              ),
                            })
                          }
                          className="col-span-2 grid size-7 cursor-pointer place-items-center justify-self-end rounded-full text-muted transition-colors hover:bg-rose-50 hover:text-rose-600 sm:col-span-1"
                        >
                          <X className="size-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div
                    className={
                      row.parts.length > 0 ? "border-t border-line p-2" : "p-2"
                    }
                  >
                    <button
                      type="button"
                      onClick={() =>
                        updateRow(row.key, {
                          parts: [...row.parts, blankPart()],
                        })
                      }
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold text-navy-600 transition-colors hover:bg-navy-50 hover:text-navy-800"
                    >
                      <Plus className="size-3.5" />
                      Add a part
                    </button>
                  </div>
                </div>
                <p className="mt-1.5 text-xs text-muted">
                  List each part separately, for example Processor, Graphics
                  card and RAM. A part&apos;s cost is what comes off the
                  bundle&apos;s value when that part is sold on its own; leave
                  it empty if you don&apos;t know it yet.
                </p>
              </div>
            )}

            {/* Photo */}
            {row.mode !== "existing" && (
              <div>
                <p className="field-label">Product photo (optional)</p>
                <div className="flex items-center gap-2.5">
                  {row.imagePreview && (
                    // A local preview of the chosen file
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={row.imagePreview}
                      alt=""
                      className="size-10 rounded-xl border border-line object-cover"
                    />
                  )}
                  <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-line bg-white px-3.5 text-xs font-semibold text-ink transition-colors hover:border-navy-200 hover:bg-navy-50">
                    <ImagePlus className="size-3.5" />
                    {row.imageFile ? "Change photo" : "Add photo"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        setRowImage(row.key, e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {row.imageFile && (
                    <button
                      type="button"
                      onClick={() => clearRowImage(row.key)}
                      className="cursor-pointer text-xs font-semibold text-muted hover:text-rose-600"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </li>
    );
  };

  return (
    <div>
      {backLink}
      <PageHeader
        title="Review import"
        description="Check each line against the photo. Open a line to edit it. Nothing is saved until you approve."
        actions={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={startOver}
              disabled={isSaving}
            >
              Start over
            </Button>
            <Button type="button" onClick={save} disabled={!canSave}>
              {isSaving ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Check className="size-4" />
              )}
              {isSaving ? "Importing…" : "Approve and import"}
            </Button>
          </>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[280px_minmax(0,1fr)]">
        {/* The photo, kept in view to compare against */}
        <div className="xl:sticky xl:top-4 xl:self-start">
          <AnimatedCard className="flex flex-col gap-4">
            {previewUrl && (
              <a
                href={previewUrl}
                target="_blank"
                rel="noreferrer"
                title="Open the photo full size"
                className="block overflow-hidden rounded-xl border border-line bg-canvas"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="The bill being imported"
                  className="max-h-64 w-full object-contain xl:max-h-[55vh]"
                />
              </a>
            )}
            {(bill.bill_number || bill.bill_date || bill.supplier_name) && (
              <dl className="flex flex-col gap-1.5 text-xs">
                {bill.bill_number && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Bill</dt>
                    <dd className="font-medium text-ink">{bill.bill_number}</dd>
                  </div>
                )}
                {bill.bill_date && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Date</dt>
                    <dd className="font-medium text-ink">{bill.bill_date}</dd>
                  </div>
                )}
                {bill.supplier_name && (
                  <div className="flex justify-between gap-3">
                    <dt className="shrink-0 text-muted">Name on bill</dt>
                    <dd className="truncate font-medium text-ink">
                      {bill.supplier_name}
                    </dd>
                  </div>
                )}
              </dl>
            )}
            <SelectMenu
              id="import_supplier"
              label="Supplier for this import"
              value={supplierId}
              onChange={setSupplierId}
              options={supplierOptions}
              searchable={supplierOptions.length > 8}
            />
          </AnimatedCard>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          {/* Totals at a glance */}
          <AnimatedCard className="flex flex-wrap items-center gap-x-8 gap-y-3">
            <div>
              <p className="text-[11px] text-muted">Lines</p>
              <p className="text-lg font-semibold tabular-nums text-ink">
                {rows.length}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-muted">Units</p>
              <p className="text-lg font-semibold tabular-nums text-ink">
                {totalUnits}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-muted">Total cost</p>
              <p className="text-lg font-semibold tabular-nums text-navy-800">
                {formatCurrency(total)}
              </p>
            </div>
            {bill.written_total != null && (
              <span
                className={`badge ring-1 ${
                  totalsDiffer
                    ? "bg-amber-50 text-amber-700 ring-amber-100"
                    : "bg-emerald-50 text-emerald-700 ring-emerald-100"
                }`}
              >
                {totalsDiffer ? (
                  <>
                    <AlertTriangle className="size-3" />
                    Bill says {formatCurrency(bill.written_total)}
                  </>
                ) : (
                  <>
                    <Check className="size-3" />
                    Matches the bill
                  </>
                )}
              </span>
            )}
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {invalidCount > 0 && (
                <span className="badge bg-rose-50 text-rose-600 ring-1 ring-rose-100">
                  {invalidCount} incomplete
                </span>
              )}
              {checkCount > 0 && (
                <span className="badge bg-amber-50 text-amber-700 ring-1 ring-amber-100">
                  {checkCount} to check
                </span>
              )}
              <button
                type="button"
                onClick={() =>
                  setRows((prev) => prev.map((r) => ({ ...r, open: !allOpen })))
                }
                className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-navy-600 hover:text-navy-800"
              >
                <ChevronDown
                  className={`size-3.5 transition-transform ${
                    allOpen ? "rotate-180" : ""
                  }`}
                />
                {allOpen ? "Collapse all" : "Expand all"}
              </button>
            </div>
          </AnimatedCard>

          {tooManyBundles && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 ring-1 ring-rose-100"
            >
              <AlertTriangle className="mt-px size-3.5 shrink-0" />
              This would create {bundleUnits} bundles, and one import can create
              at most {MAX_IMPORT_BUNDLES}. Save some lines as a new product
              instead, or remove lines and import them separately.
            </p>
          )}

          <ul className="flex flex-col gap-2.5">{rows.map(renderLine)}</ul>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={addRow}
            >
              <Plus className="size-3.5" />
              Add a line
            </Button>
            <Button type="button" onClick={save} disabled={!canSave}>
              {isSaving ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Check className="size-4" />
              )}
              {isSaving ? "Importing…" : "Approve and import"}
            </Button>
          </div>

          <datalist id="bulk-import-bundle-types">
            {bundleTypes.map((type) => (
              <option key={type} value={type} />
            ))}
          </datalist>
          <datalist id="bulk-import-component-names">
            {componentNames.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </div>
      </div>
    </div>
  );
}
