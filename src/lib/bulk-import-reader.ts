import Anthropic from "@anthropic-ai/sdk";
import {
  BillImageType,
  ExtractedBill,
  ExtractedBillItem,
} from "./bulk-import";

// Server-only: reads a bill photo with Claude. Kept apart from the route so
// the reading itself can be run and checked on its own.

const nullable = (type: "string" | "number") => ({
  anyOf: [{ type }, { type: "null" }],
});

/** The shape Claude must answer in. */
export const BILL_SCHEMA = {
  type: "object",
  properties: {
    bill_number: nullable("string"),
    bill_date: nullable("string"),
    supplier_name: nullable("string"),
    written_total: nullable("number"),
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          details: { type: "string" },
          section: { type: "string" },
          quantity: { type: "integer" },
          unit_cost: { type: "number" },
          line_total: nullable("number"),
          uncertain: { type: "boolean" },
          note: { type: "string" },
          is_system: { type: "boolean" },
          components: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string" },
                model: { type: "string" },
              },
              required: ["name", "model"],
              additionalProperties: false,
            },
          },
        },
        required: [
          "name",
          "details",
          "section",
          "quantity",
          "unit_cost",
          "line_total",
          "uncertain",
          "note",
          "is_system",
          "components",
        ],
        additionalProperties: false,
      },
    },
  },
  required: [
    "bill_number",
    "bill_date",
    "supplier_name",
    "written_total",
    "items",
  ],
  additionalProperties: false,
};

export const SYSTEM_PROMPT = `You read photos of purchase bills for a computer shop in Pakistan so the items can be added to the shop's inventory. The bills are usually handwritten on lined paper and list used or refurbished computer hardware: desktop systems, workstations, laptops, graphics cards, monitors, RAM, drives and similar parts. Amounts are in Pakistani rupees.

A person will check your reading against the photo before anything is saved, so your job is an accurate, complete transcription into structured data, with honest flags wherever the handwriting leaves you unsure. A flagged doubt is far more useful than a confident guess, because an unflagged mistake goes straight into stock counts and cost prices.

How these bills are usually laid out:
- Each line is one item: a description, then "@" and the price for one unit, then "=" and the line total, and the quantity as a small number at the far right edge of the line (often zero-padded, like 01 or 07).
- Lines are grouped under headings such as "Systems" or "Cards". Put the heading the item sits under in "section". Use an empty string when there is no heading.
- A ditto mark (", '', or a short dash at the start of a line) means "same as the line above" for that part of the description. Write the repeated text out in full, so every item stands on its own.
- A subtotal or grand total line is not an item. Put the bill's final grand total in "written_total".
- Stamps or scribbles such as "Posted" or "Paid" are not items.

For each item:
- "name": the short model or item name as written (for example "T5150", "Quadro K2000", "22 inch touch"). Keep the shop's own wording and model numbers; do not add a brand or spec that is not on the page.
- "details": the rest of the description, such as processor, generation, graphics card or memory (for example "E3-1245v5 + R9-350 2GB"). Empty string when there is none.
- "quantity", "unit_cost", "line_total": the numbers for that line. Use the arithmetic to help read unclear digits: quantity times unit cost should equal the line total, and the line totals should add up to the written totals. When a digit could be read two ways, prefer the reading that makes the arithmetic work.
- If one of the three numbers is missing from the line, work it out from the other two and say so in "note".
- Set "uncertain" to true and explain briefly in "note" whenever a name, a digit or the arithmetic is in doubt (for example "unit cost could be 7500 or 1500; 7500 matches the line total"). Leave "note" empty and "uncertain" false when the line is clear.

Complete systems and their parts:
- Set "is_system" to true when the line is a complete computer (a desktop, tower, workstation, all-in-one or laptop) rather than a single part. The shop keeps each system as a bundle of parts so that parts can later be sold out of it, so the parts named on the line matter.
- The description of a system usually lists its parts joined by "+", for example "E3-1245v6 + R9-350 2GB + 20GB". Each of those is a different part. Put one entry per part in "components": "name" is the kind of part and "model" is what is written for it. Use these kinds where they fit: Processor, Graphics card, RAM, SSD, Hard drive, Motherboard, Power supply, Casing. In the example that gives Processor "E3-1245v6", Graphics card "R9-350 2GB" and RAM "20GB".
- Reading hints for parts: a size on its own such as "8GB", "16GB" or "20GB" is RAM; a size next to a graphics card name ("R9-350 2GB") is that card's memory and belongs in its model; "i5 6th", "i7 3rd" or a Xeon name such as "E3-1245v5" is the processor; "500GB" or "1TB" is a drive.
- "BB" means barebone: the system comes without a processor. A generation in brackets after it, such as "BB (4th)", says which processor generation the board takes. Keep that text in "details" and list no Processor.
- Only list parts that are written on the line. Leave "components" empty when none are named, and always empty when "is_system" is false.
- Still put the whole description in "details" as written, so nothing is lost.

For the bill itself: "bill_number" and "supplier_name" as written, "bill_date" as YYYY-MM-DD when the date is readable (dates on these bills are day-month-year), otherwise null. Use null for anything that is not on the page.

If the photo is not a bill or list of items, return an empty "items" list.`;

const asText = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";

const asAmount = (value: unknown): number | null => {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** Checks the model's answer field by field; anything malformed is dropped. */
export function normalizeBill(raw: unknown): ExtractedBill {
  const bill = (raw ?? {}) as Record<string, unknown>;
  const rawItems = Array.isArray(bill.items) ? bill.items : [];

  const items: ExtractedBillItem[] = [];
  for (const entry of rawItems) {
    const item = (entry ?? {}) as Record<string, unknown>;
    const name = asText(item.name);
    if (!name) continue;
    const quantity = Math.round(asAmount(item.quantity) ?? 0);
    items.push({
      name,
      details: asText(item.details),
      section: asText(item.section),
      quantity: quantity > 0 ? quantity : 1,
      unit_cost: asAmount(item.unit_cost) ?? 0,
      line_total: item.line_total === null ? null : asAmount(item.line_total),
      // A line whose quantity had to be defaulted needs a look as well
      uncertain: item.uncertain === true || quantity <= 0,
      note: asText(item.note),
      is_system: item.is_system === true,
      components: (Array.isArray(item.components) ? item.components : [])
        .map((part) => {
          const p = (part ?? {}) as Record<string, unknown>;
          return { name: asText(p.name), model: asText(p.model) };
        })
        .filter((part) => part.name || part.model),
    });
  }

  return {
    bill_number: asText(bill.bill_number) || null,
    bill_date: /^\d{4}-\d{2}-\d{2}$/.test(asText(bill.bill_date))
      ? asText(bill.bill_date)
      : null,
    supplier_name: asText(bill.supplier_name) || null,
    written_total:
      bill.written_total === null ? null : asAmount(bill.written_total),
    items,
  };
}

/** Sends the photo to Claude and returns the raw API response. */
export function requestBillReading(
  client: Anthropic,
  mediaType: BillImageType,
  data: string
) {
  return client.beta.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    // If a safety classifier declines the request, the API re-runs it on
    // Anthropic's recommended fallback model instead of returning nothing
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    // Handwriting needs careful reading; the default (medium) is tuned for speed
    output_config: {
      effort: "high",
      format: { type: "json_schema", schema: BILL_SCHEMA },
    },
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image",
            source: { type: "base64", media_type: mediaType, data },
          },
          { type: "text", text: "Read every item on this bill." },
        ],
      },
    ],
  });
}
