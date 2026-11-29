"use server";

import { createClientServer } from "@/lib/supabase/server";
import { Product, ProductOption, FormState } from "@/lib/types";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { LOW_STOCK_THRESHOLD } from "@/lib/constants";
import { getAuthUser } from "@/lib/supabase/auth";

export async function uploadProductImage(file: File): Promise<string | null> {
  const supabase = await createClientServer();

  const fileName = `${Date.now()}_${file.name}`;
  const filePath = `products/${fileName}`;

  const { error: uploadError } = await supabase.storage
    .from("images")
    .upload(filePath, file, {
      cacheControl: "3600",
      upsert: true,
    });

  if (uploadError) {
    console.error("Image upload failed:", uploadError.message);
    return null;
  }

  const { data } = supabase.storage.from("images").getPublicUrl(filePath);
  return data.publicUrl;
}

export async function insertProduct(
  previousState: FormState<ProductOption>,
  formData: FormData
): Promise<FormState<ProductOption>> {
  const supabase = await createClientServer();

  const user = await getAuthUser(supabase);

  if (!user) {
    return { success: false, message: "User not authenticated." };
  }

  const name = formData.get("product_name") as string;
  const type = formData.get("product_type") as string;
  const category = formData.get("product_category") as string;
  const amountStockStr = formData.get("amount_stock") as string;
  const priceBuyStr = formData.get("buy_price") as string;
  const priceSellStr = formData.get("sell_price") as string;
  const supplierIDStr = formData.get("supplier_id") as string;
  const imageFile = formData.get("image_file") as File;

  if (
    !name ||
    !type ||
    !category ||
    !amountStockStr ||
    !priceSellStr ||
    !supplierIDStr
  ) {
    return {
      success: false,
      message: "All fields are required, except the cost price.",
    };
  }

  const amount_stock = parseFloat(amountStockStr);
  // The cost price is optional; left empty it is recorded as zero
  const buy_price = priceBuyStr ? parseFloat(priceBuyStr) : 0;
  const sell_price = parseFloat(priceSellStr);
  const supplier_id = parseInt(supplierIDStr, 10);

  if (
    isNaN(amount_stock) ||
    isNaN(buy_price) ||
    isNaN(sell_price) ||
    isNaN(supplier_id)
  ) {
    return { success: false, message: "Invalid number format." };
  }

  let imageUrl = "";
  if (imageFile && imageFile.size > 0) {
    const uploadedUrl = await uploadProductImage(imageFile);
    if (!uploadedUrl) {
      return { success: false, message: "Image upload failed." };
    }
    imageUrl = uploadedUrl;
  }

  const { data, error } = await supabase
    .from("products")
    .insert({
      product_name: name,
      product_type: type,
      product_category: category,
      amount_stock: amount_stock,
      buy_price: buy_price,
      sell_price: sell_price,
      product_image: imageUrl,
      user_id: user.id,
      supplier_id: supplier_id,
    })
    .select(
      "id, product_name, product_type, buy_price, sell_price, amount_stock, supplier_id"
    )
    .single();

  if (error) {
    console.error("Failed to insert product:", error.message);
    return { success: false, message: "Failed to insert product." };
  }

  revalidatePath("/inventory");
  return {
    success: true,
    message: "Product added successfully!",
    data: { ...data, id: String(data.id) },
  };
}

export async function updateProduct(
  previousState: FormState | null,
  formData: FormData
): Promise<FormState> {
  const supabase = await createClientServer();

  const id = Number(formData.get("id"));
  if (isNaN(id)) return { success: false, message: "Invalid Product ID." };

  const { data: oldProduct, error: fetchError } = await supabase
    .from("products")
    .select("product_image")
    .eq("id", id)
    .single();

  if (fetchError) {
    return { success: false, message: "Product not found." };
  }

  const product_name = formData.get("product_name") as string;
  const product_type = formData.get("product_type") as string;
  const product_category = formData.get("product_category") as string;
  // The cost price is optional; left empty it is recorded as zero
  const buyPriceStr = (formData.get("buy_price") as string | null) ?? "";
  const buy_price = buyPriceStr.trim() === "" ? 0 : parseFloat(buyPriceStr);
  const sell_price = parseFloat(formData.get("sell_price") as string);
  const imageFile = formData.get("image_file") as File | null;

  let imageUrl = "";
  if (imageFile && imageFile instanceof File && imageFile.size > 0) {
    const uploadedUrl = await uploadProductImage(imageFile);
    if (!uploadedUrl) {
      return { success: false, message: "Image upload failed." };
    }
    imageUrl = uploadedUrl;
  } else {
    imageUrl = oldProduct.product_image;
  }

  if (!product_name || !product_type || !product_category) {
    return { success: false, message: "Please fill all required fields." };
  }

  if (isNaN(sell_price) || sell_price < 0) {
    return { success: false, message: "Enter a sell price." };
  }
  if (isNaN(buy_price) || buy_price < 0) {
    return { success: false, message: "Enter a valid cost price." };
  }

  const { error } = await supabase
    .from("products")
    .update({
      product_name,
      product_type,
      product_category,
      buy_price,
      sell_price,
      product_image: imageUrl,
    })
    .eq("id", id);

  if (error) {
    console.error("Update Product Error:", error.message);
    return { success: false, message: `Update failed: ${error.message}` };
  }

  if (oldProduct.product_image) {
    await deleteProductImage(oldProduct.product_image);
  }

  revalidatePath(`/product/${id}`);
  revalidatePath("/inventory");
  return { success: true, message: "Product updated successfully." };
}

/** Puts units into stock directly, without a purchase order. */
export async function addProductStock(
  productId: number,
  quantity: number
): Promise<FormState<{ amount_stock: number }>> {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return { success: false, message: "Enter a whole number above zero." };
  }

  const supabase = await createClientServer();

  const { data: product, error: fetchError } = await supabase
    .from("products")
    .select("amount_stock")
    .eq("id", productId)
    .is("archived_at", null)
    .maybeSingle();

  if (fetchError || !product) {
    return { success: false, message: "Could not find the product." };
  }

  const amount_stock = product.amount_stock + quantity;

  // Only applies if the stock is still what we just read, so a sale made in
  // between is never overwritten.
  const { data: updated, error } = await supabase
    .from("products")
    .update({ amount_stock })
    .eq("id", productId)
    .eq("amount_stock", product.amount_stock)
    .select("id");

  if (error) {
    console.error("Add Stock Error:", error.message);
    return { success: false, message: `Could not add stock: ${error.message}` };
  }

  if (!updated?.length) {
    return {
      success: false,
      message: "Stock changed in the meantime. Please try again.",
    };
  }

  revalidatePath(`/product/${productId}`);
  revalidatePath("/inventory");
  revalidatePath("/dashboard");
  return {
    success: true,
    message: `Stock increased by ${quantity}.`,
    data: { amount_stock },
  };
}

/** Takes units out of stock without a sale (damaged, lost, miscounted, ...). */
export async function reduceProductStock(
  productId: number,
  quantity: number
): Promise<FormState> {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return { success: false, message: "Enter a whole number above zero." };
  }

  const supabase = await createClientServer();

  const { data: product, error: fetchError } = await supabase
    .from("products")
    .select("amount_stock")
    .eq("id", productId)
    .is("archived_at", null)
    .maybeSingle();

  if (fetchError || !product) {
    return { success: false, message: "Could not find the product." };
  }

  if (quantity > product.amount_stock) {
    return {
      success: false,
      message: `Only ${product.amount_stock} in stock.`,
    };
  }

  // Only applies if the stock is still what we just read, so a sale made in
  // between is never overwritten.
  const { data: updated, error } = await supabase
    .from("products")
    .update({ amount_stock: product.amount_stock - quantity })
    .eq("id", productId)
    .eq("amount_stock", product.amount_stock)
    .select("id");

  if (error) {
    console.error("Reduce Stock Error:", error.message);
    return { success: false, message: `Could not reduce stock: ${error.message}` };
  }

  if (!updated?.length) {
    return {
      success: false,
      message: "Stock changed in the meantime. Please try again.",
    };
  }

  revalidatePath(`/product/${productId}`);
  revalidatePath("/inventory");
  revalidatePath("/dashboard");
  return { success: true, message: `Stock reduced by ${quantity}.` };
}

export async function deleteProductImage(imageUrl: string): Promise<boolean> {
  const supabase = await createClientServer();
  const BUCKET_NAME = "images";

  if (!imageUrl || imageUrl.endsWith("/product.svg")) {
    return true;
  }

  try {
    const path = imageUrl.split(`/${BUCKET_NAME}/`)[1];

    if (!path) {
      console.error("Invalid image URL path for deletion:", imageUrl);
      return false;
    }
    const { error } = await supabase.storage.from(BUCKET_NAME).remove([path]);

    if (error) {
      console.error("Error deleting product image:", error.message);
      return false;
    }
    return true;
  } catch (e) {
    console.error("Error parsing image URL:", e);
    return false;
  }
}

export async function deleteProduct(productId: number): Promise<FormState> {
  const supabase = await createClientServer();

  const { data: product, error: fetchError } = await supabase
    .from("products")
    .select("product_image")
    .eq("id", productId)
    .single();

  if (fetchError || !product) {
    return { success: false, message: "Could not find the product." };
  }

  const { error } = await supabase
    .from("products")
    .delete()
    .eq("id", productId);

  // Foreign key violation (23503, or 23001 on newer Postgres): the product
  // appears in orders or sales. Those records must keep pointing at it, so
  // archive it instead of deleting.
  if (error?.code === "23503" || error?.code === "23001") {
    const { error: archiveError } = await supabase
      .from("products")
      .update({
        archived_at: new Date().toISOString(),
        low_stock_alerts: false,
      })
      .eq("id", productId);

    if (archiveError) {
      console.error("Archive Product Error:", archiveError.message);
      return {
        success: false,
        message: `Delete failed: ${archiveError.message}`,
      };
    }

    revalidatePath("/inventory");
    revalidatePath("/dashboard");
    return {
      success: true,
      message:
        "Product removed from inventory. Its order and sales history was kept.",
    };
  }

  if (error) {
    console.error("Delete Product Error:", error.message);
    return { success: false, message: `Delete failed: ${error.message}` };
  }

  if (product.product_image) {
    await deleteProductImage(product.product_image);
  }

  revalidatePath("/inventory");
  revalidatePath("/dashboard");
  return { success: true, message: "Product deleted." };
}

export async function getTotalProducts() {
  const supabase = await createClientServer();
  const { error, count } = await supabase
    .from("products")
    .select("*", { count: "exact", head: true })
    .is("archived_at", null);

  if (error) {
    console.error("Error fetching total products: ", error.message);
    return null;
  } else {
    return { count };
  }
}

export async function getTotalCategoryProducts() {
  const supabase = await createClientServer();
  const { data: categories, error } = await supabase
    .from("products")
    .select("product_category")
    .is("archived_at", null);

  const uniqueCategories = Array.from(
    new Set(categories?.map((p) => p.product_category))
  );
  const totalCategories = uniqueCategories.length;

  if (error) {
    console.error("Error fetching total category products: ", error.message);
    return null;
  } else {
    return { totalCategories };
  }
}

export async function getTotalLowStockProducts() {
  const supabase = await createClientServer();
  const [
    { count: lowStockCount, error: errorLow },
    { count: noStockCount, error: errorNo },
  ] = await Promise.all([
    supabase
      .from("products")
      .select("*", { count: "exact", head: true })
      .gt("amount_stock", 0)
      .lt("amount_stock", LOW_STOCK_THRESHOLD)
      .eq("low_stock_alerts", true)
      .is("archived_at", null),
    supabase
      .from("products")
      .select("*", { count: "exact", head: true })
      .eq("amount_stock", 0)
      .eq("low_stock_alerts", true)
      .is("archived_at", null),
  ]);

  if (errorLow || errorNo) {
    console.error("Error fetching stock products: ", errorLow?.message);
    console.error("Error fetching stock products: ", errorNo?.message);
    return null;
  } else {
    return { lowStockCount, noStockCount };
  }
}

export async function getTotalInventoryValue() {
  const supabase = await createClientServer();
  const { data, error } = await supabase
    .from("products")
    .select("buy_price, amount_stock")
    .is("archived_at", null);

  if (error) {
    console.error("Error fetching inventory value data: ", error.message);
    return null;
  }

  const totalValue = data.reduce((acc, product) => {
    const buyPrice = product.buy_price || 0;
    const stock = product.amount_stock || 0;
    return acc + buyPrice * stock;
  }, 0);

  return { totalValue };
}

export async function getProductById(id: string): Promise<Product | null> {
  const numericId = parseInt(id, 10);

  if (isNaN(numericId)) {
    console.error("Invalid product ID:", id);
    return null;
  }

  const supabase = await createClientServer();
  const { data, error } = await supabase
    .from("products")
    .select(
      `
      *,
      supplier:suppliers (
        id,
        supplier_name,
        contact_number,
        purchase_link
      )
    `
    )
    .match({ id: numericId })
    .is("archived_at", null)
    .maybeSingle();

  if (!data) {
    return redirect("/inventory");
  }

  if (error) {
    console.error("Error fetching product:", error.message);
    return null;
  }

  return data;
}

export async function getProductStockStats(productId: number) {
  const supabase = await createClientServer();

  const { data, error } = await supabase
    .from("order_items")
    .select(
      `
      quantity,
      order_data:orders ( status )
    `
    )
    .eq("product_id", productId);

  if (error) {
    console.error("Error fetching product stock stats:", error.message);
    return { pendingStock: 0, shippedStock: 0 };
  }

  let pendingStock = 0;
  let shippedStock = 0;

  data.forEach((item) => {
    const order = item.order_data as unknown as { status: string } | null;
    const status = order?.status;
    if (status === "Pending") {
      pendingStock += item.quantity;
    } else if (status === "Shipped") {
      shippedStock += item.quantity;
    }
  });

  return { pendingStock, shippedStock };
}

export async function getPaginatedProductsByUser(
  page: number,
  pageSize: number,
  filter: string | null,
  searchQuery?: string,
  /** Exact category name, or "__none__" for products without a category. */
  category?: string | null,
  /** Supplier id, or "__none__" for products without a supplier. */
  supplierId?: string | null
) {
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const supabase = await createClientServer();

  let query = supabase
    .from("products")
    .select(
      `
    *,
    supplier:suppliers (
      id,
      supplier_name
    )
  `,
      { count: "exact" }
    )
    .is("archived_at", null)
    .range(from, to)
    .order("amount_stock");

  if (filter === "In-Stock") {
    query = query.gt("amount_stock", 9);
  } else if (filter === "Low Stock") {
    query = query.gt("amount_stock", 0).lt("amount_stock", 10);
  } else if (filter === "Out of Stock") {
    query = query.eq("amount_stock", 0);
  }

  if (searchQuery) {
    query = query.ilike("product_name", `%${searchQuery}%`);
  }

  if (category === "__none__") {
    query = query.or('product_category.is.null,product_category.eq.""');
  } else if (category) {
    query = query.eq("product_category", category);
  }

  if (supplierId === "__none__") {
    query = query.is("supplier_id", null);
  } else if (supplierId) {
    query = query.eq("supplier_id", supplierId);
  }

  const { data, error, count } = await query;

  if (error) throw error;

  return { data, total: count ?? 0 };
}

export async function getAllProductsForSelect() {
  const supabase = await createClientServer();

  const { data, error } = await supabase
    .from("products")
    .select(
      "id, product_name, product_type, buy_price, sell_price, amount_stock, supplier_id"
    )
    .is("archived_at", null)
    .order("product_name");

  if (error) {
    console.error("Error fetching all products:", error.message);
    return [];
  }

  return data;
}
