"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { echo, type Echo } from "@/lib/form-values";
import { nairaToKobo } from "@/lib/money";
import { requireSeller } from "@/lib/session";
import { advanceFulfilment, type Fulfilment } from "@/repositories/orders";
import { CATEGORIES, createProduct, setProductActive, updateProduct } from "@/repositories/products";

const PRODUCT_FIELDS = ["title", "description", "category", "price", "stock", "imageUrl"] as const;

export interface ProductFormState extends Echo {
  error?: string;
  /** The current stock, when a sale changed it during the edit. */
  stock?: number;
}

const productSchema = z.object({
  title: z.string().trim().min(3, "The title needs at least 3 characters.").max(120),
  description: z.string().trim().max(2_000, "Keep the description under 2,000 characters."),
  category: z.enum(CATEGORIES, { message: "Choose a category." }),
  price: z.string().transform((value, ctx) => {
    const kobo = nairaToKobo(value);
    if (!kobo) ctx.addIssue({ code: "custom", message: "Enter a price in naira, e.g. 12500." });
    return kobo ?? 0;
  }),
  stock: z.coerce.number({ message: "Enter the stock as a whole number." }).int("Enter the stock as a whole number.").min(0).max(100_000),
  imageUrl: z
    .string()
    .trim()
    .max(500)
    .transform((value) => value || null)
    // An https link, or one of the photos shipped with the site.
    .refine(
      (value) => value === null || /^https:\/\/\S+$/.test(value) || /^\/products\/[a-z0-9-]+\.(jpg|png|webp)$/.test(value),
      "The image address must start with https://",
    ),
});

const readProduct = (form: FormData) =>
  productSchema.safeParse({
    title: form.get("title"),
    description: form.get("description") ?? "",
    category: form.get("category"),
    price: form.get("price") ?? "",
    stock: form.get("stock"),
    imageUrl: form.get("imageUrl") ?? "",
  });

export async function saveProduct(state: ProductFormState, form: FormData): Promise<ProductFormState> {
  const seller = await requireSeller();
  // The stock the form started from is carried through every error, so a
  // stock conflict resolved once is not forgotten on the next mistake.
  const startedFrom = z.coerce.number().int().min(0).safeParse(form.get("loadedStock"));
  const failed = (error: string, extra: Partial<ProductFormState> = {}) => ({
    error,
    ...echo(state, form, PRODUCT_FIELDS),
    ...(startedFrom.success && form.get("loadedStock") !== null ? { stock: startedFrom.data } : {}),
    ...extra,
  });
  const parsed = readProduct(form);
  if (!parsed.success) return failed(parsed.error.issues[0].message);

  const productId = form.get("productId");
  if (typeof productId === "string" && productId) {
    const loadedStock = z.coerce.number().int().min(0).safeParse(form.get("loadedStock"));
    if (!z.string().uuid().safeParse(productId).success || !loadedStock.success) {
      return failed("That product was not found in your shop.");
    }
    const result = await updateProduct(seller.id, productId, parsed.data, loadedStock.data);
    if (result === "not_found") return failed("That product was not found in your shop.");
    if (result !== "updated") {
      const answer = failed(`Some sold while you were editing: the stock is now ${result.stockChangedTo}. Check the stock and save again.`, {
        stock: result.stockChangedTo,
      });
      answer.values.stock = String(result.stockChangedTo);
      return answer;
    }
  } else {
    await createProduct(seller.id, parsed.data);
  }
  revalidatePath("/", "layout");
  redirect("/seller/products");
}

export async function toggleProduct(form: FormData) {
  const seller = await requireSeller();
  const productId = z.string().uuid().safeParse(form.get("productId"));
  if (productId.success) await setProductActive(seller.id, productId.data, form.get("active") === "true");
  revalidatePath("/", "layout");
}

export async function moveOrderOn(form: FormData) {
  const seller = await requireSeller();
  const orderId = z.string().uuid().safeParse(form.get("orderId"));
  const from = z.enum(["processing", "shipped"]).safeParse(form.get("from"));
  if (orderId.success && from.success) await advanceFulfilment(seller.id, orderId.data, from.data as Fulfilment);
  revalidatePath("/seller", "layout");
  revalidatePath("/orders");
}
