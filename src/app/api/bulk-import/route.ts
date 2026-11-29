import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { createClientServer } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/auth";
import {
  BILL_IMAGE_TYPES,
  BillImageType,
  MAX_BILL_IMAGE_BYTES,
} from "@/lib/bulk-import";
import { normalizeBill, requestBillReading } from "@/lib/bulk-import-reader";

// Reading a handwritten page takes a while; don't let the platform cut it off
export const maxDuration = 300;
export const runtime = "nodejs";

function badRequest(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

/** Reads a photo of a bill with Claude and returns its items as data. */
export async function POST(request: Request) {
  const supabase = await createClientServer();
  const user = await getAuthUser(supabase);
  if (!user) return badRequest("Please sign in again.", 401);

  if (!process.env.ANTHROPIC_API_KEY) {
    return badRequest(
      "Bill reading is not set up: ANTHROPIC_API_KEY is missing on the server.",
      500
    );
  }

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("image");
  } catch {
    return badRequest("Could not read the upload. Try a smaller photo.");
  }

  if (!(file instanceof File) || file.size === 0) {
    return badRequest("Choose a photo of the bill first.");
  }
  if (!BILL_IMAGE_TYPES.includes(file.type as BillImageType)) {
    return badRequest("Use a JPG, PNG or WebP photo.");
  }
  if (file.size > MAX_BILL_IMAGE_BYTES) {
    return badRequest("That photo is too large. Use one under 8 MB.");
  }

  const data = Buffer.from(await file.arrayBuffer()).toString("base64");

  // Resolves ANTHROPIC_API_KEY from the environment
  const client = new Anthropic();

  try {
    const response = await requestBillReading(
      client,
      file.type as BillImageType,
      data
    );

    if (response.stop_reason === "refusal") {
      return badRequest(
        "This photo could not be processed. Try a different photo of the bill.",
        422
      );
    }
    if (response.stop_reason === "max_tokens") {
      return badRequest(
        "This bill is too long to read in one go. Photograph it in two parts and import each.",
        422
      );
    }

    const text = response.content
      .filter((block) => block.type === "text")
      .map((block) => block.text)
      .join("");

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      console.error("Bulk import: model returned unparseable output");
      return badRequest("The bill could not be read. Please try again.", 502);
    }

    const bill = normalizeBill(parsed);
    if (bill.items.length === 0) {
      return badRequest(
        "No items were found in this photo. Make sure the whole bill is visible and in focus.",
        422
      );
    }

    return NextResponse.json({ bill });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      console.error("Bulk import: Anthropic API key rejected");
      return badRequest(
        "The Anthropic API key was rejected. Check ANTHROPIC_API_KEY.",
        500
      );
    }
    if (error instanceof Anthropic.RateLimitError) {
      return badRequest(
        "Too many requests right now. Wait a moment and try again.",
        429
      );
    }
    if (error instanceof Anthropic.BadRequestError) {
      console.error("Bulk import: bad request:", error.message);
      return badRequest(
        "The photo could not be read. Try a clearer or smaller photo.",
        400
      );
    }
    if (error instanceof Anthropic.APIConnectionError) {
      return badRequest(
        "Could not reach the bill reader. Check the connection and try again.",
        503
      );
    }
    if (error instanceof Anthropic.APIError) {
      console.error(`Bulk import: API error ${error.status}:`, error.message);
      return badRequest(
        "The bill reader is having trouble. Try again in a moment.",
        502
      );
    }
    console.error("Bulk import: unexpected error:", error);
    return badRequest("Something went wrong reading the bill.", 500);
  }
}
