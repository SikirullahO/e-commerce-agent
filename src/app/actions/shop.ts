"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { config } from "@/lib/config";
import { echo, type Echo } from "@/lib/form-values";
import { currentUser, requireUser } from "@/lib/session";
import { changeCartLine, MAX_PER_LINE } from "@/repositories/cart";
import { cancelPendingOrder, createPendingOrder, releaseExpiredOrders } from "@/services/checkout";
import { initializePayment } from "@/services/paystack";

export interface CartActionState {
  error?: string;
  message?: string;
}

const id = z.string().uuid();

export async function addToCart(_state: CartActionState, form: FormData): Promise<CartActionState> {
  const user = await currentUser();
  const productId = id.safeParse(form.get("productId"));
  if (!productId.success) return { error: "That product was not found." };
  if (!user) redirect(`/login?next=${encodeURIComponent(String(form.get("returnTo") ?? "/"))}`);
  await releaseExpiredOrders();
  const result = await changeCartLine(user.id, productId.data, { delta: 1 });
  revalidatePath("/", "layout");
  if (!result.ok) return { error: result.reason === "out_of_stock" ? "Sorry, it is out of stock." : "That product was not found." };
  if (result.quantity < result.previous) {
    return { error: `Only ${result.quantity} left: your cart was reduced to ${result.quantity}.` };
  }
  if (result.quantity === result.previous) {
    return { error: `You already have the most you can buy (${result.quantity}) in your cart.` };
  }
  return { message: `Added. You have ${result.quantity} in your cart.` };
}

export async function setCartQuantity(form: FormData) {
  const user = await requireUser("/cart");
  const productId = id.safeParse(form.get("productId"));
  const quantity = z.coerce.number().int().min(0).max(MAX_PER_LINE).safeParse(form.get("quantity"));
  if (productId.success && quantity.success) {
    await changeCartLine(user.id, productId.data, { quantity: quantity.data });
  }
  revalidatePath("/", "layout");
}

const deliverySchema = z.object({
  fullName: z.string().trim().min(2, "Enter the receiver's full name.").max(80),
  phone: z
    .string()
    .trim()
    .regex(/^(\+?234|0)[789][01]\d{8}$/, "Enter a Nigerian phone number, e.g. 08012345678."),
  address: z.string().trim().min(5, "Enter the delivery address.").max(200),
  city: z.string().trim().min(2, "Enter the city.").max(60),
  state: z.string().trim().min(2, "Choose the state.").max(40),
});

export interface CheckoutState extends Echo {
  error?: string;
}

const DELIVERY_FIELDS = ["fullName", "phone", "address", "city", "state"] as const;

export async function checkout(state: CheckoutState, form: FormData): Promise<CheckoutState> {
  const user = await requireUser("/cart");
  const failed = (error: string) => ({ error, ...echo(state, form, DELIVERY_FIELDS) });
  const delivery = deliverySchema.safeParse(Object.fromEntries(DELIVERY_FIELDS.map((field) => [field, form.get(field) ?? ""])));
  if (!delivery.success) return failed(delivery.error.issues[0].message);
  if (!config.paystackSecretKey) return failed("Payments are not set up on this site yet.");

  const order = await createPendingOrder(user.id, delivery.data);
  if (!order.ok) {
    revalidatePath("/", "layout");
    return order.reason === "empty"
      ? failed("Your cart is empty.")
      : failed(`Not enough stock now for: ${order.titles?.join(", ")}. Update your cart and try again.`);
  }

  let paymentPage: string;
  try {
    paymentPage = await initializePayment({
      email: user.email,
      amount: order.total,
      reference: order.reference,
      callbackUrl: `${config.appUrl}/checkout/callback`,
    });
  } catch (error) {
    console.error("Paystack could not start the payment", error);
    await cancelPendingOrder(order.orderId);
    return failed("Paystack could not start the payment. Nothing was charged; please try again.");
  }
  redirect(paymentPage);
}
