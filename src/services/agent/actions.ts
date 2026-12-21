import "server-only";
import { z } from "zod";
import { formatNaira } from "@/lib/money";
import type { SessionUser } from "@/lib/session";
import { changeCartLine } from "@/repositories/cart";
import { getSellerProduct, setProductActive, setProductPrice, setProductStockIf } from "@/repositories/products";

export interface ActionOutcome {
  ok: boolean;
  message: string;
  cartChanged?: boolean;
}

const id = z.string().uuid();

/**
 * What each approved proposal does. Every one is checked again now, as the
 * person approving it: the product may have changed or sold since.
 */
const ACTIONS: Record<string, (payload: unknown, user: SessionUser) => Promise<ActionOutcome>> = {
  "cart.add": async (payload, user) => {
    const { productId, quantity } = z.object({ productId: id, quantity: z.number().int().min(1).max(20) }).parse(payload);
    const result = await changeCartLine(user.id, productId, { delta: quantity });
    if (!result.ok) return { ok: false, message: result.reason === "out_of_stock" ? "It sold out in the meantime." : "That product is no longer available." };
    if (result.quantity < result.previous) {
      return { ok: false, cartChanged: true, message: `Not added: only ${result.quantity} left, so your cart was reduced to ${result.quantity}.` };
    }
    if (result.quantity === result.previous) return { ok: false, message: `Your cart already holds the most available (${result.quantity}).` };
    const added = result.quantity - result.previous;
    return {
      ok: true,
      cartChanged: true,
      message: result.capped ? `Added ${added}: that was all the stock. You now have ${result.quantity}.` : `Added. You now have ${result.quantity} in your cart.`,
    };
  },
  "cart.remove": async (payload, user) => {
    const { productId } = z.object({ productId: id }).parse(payload);
    const result = await changeCartLine(user.id, productId, { quantity: 0 });
    return result.ok && result.previous > 0
      ? { ok: true, cartChanged: true, message: "Removed from your cart." }
      : { ok: false, message: "It was no longer in your cart." };
  },
  "product.price": async (payload, user) => {
    if (!user.shopName) return { ok: false, message: "Only the shop can change its prices." };
    const { productId, price } = z.object({ productId: id, price: z.number().int().positive() }).parse(payload);
    return (await setProductPrice(user.id, productId, price))
      ? { ok: true, message: `Price changed to ${formatNaira(price)}.` }
      : { ok: false, message: "That product is no longer in your shop." };
  },
  "product.stock": async (payload, user) => {
    if (!user.shopName) return { ok: false, message: "Only the shop can change its stock." };
    const { productId, stock, expectedStock } = z
      .object({ productId: id, stock: z.number().int().min(0), expectedStock: z.number().int().min(0) })
      .parse(payload);
    const result = await setProductStockIf(user.id, productId, stock, expectedStock);
    if (result === "updated") return { ok: true, message: `Stock set to ${stock}.` };
    if (result === "not_found") return { ok: false, message: "That product is no longer in your shop." };
    return { ok: false, message: `Not changed: the stock moved to ${result.stockChangedTo} after this was proposed. Ask again.` };
  },
  "product.listed": async (payload, user) => {
    if (!user.shopName) return { ok: false, message: "Only the shop can list or hide its products." };
    const { productId, listed } = z.object({ productId: id, listed: z.boolean() }).parse(payload);
    const product = await getSellerProduct(user.id, productId);
    if (!product) return { ok: false, message: "That product is no longer in your shop." };
    await setProductActive(user.id, productId, listed);
    return { ok: true, message: listed ? `${product.title} is listed again.` : `${product.title} is hidden from buyers.` };
  },
};

export const executeAction = async (action: string, payload: unknown, user: SessionUser): Promise<ActionOutcome> => {
  const run = ACTIONS[action];
  if (!run) return { ok: false, message: "This kind of change is not supported." };
  return run(payload, user);
};
