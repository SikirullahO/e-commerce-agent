/** Prices are integer kobo (₦1 = 100 kobo), so sums never round. */
export const SHIPPING_PER_SELLER = 1_500_00;
export const COMMISSION_BPS = 500; // 5%
/** ₦1 billion: the highest price a product may have (the database checks it too). */
export const MAX_PRICE = 100_000_000_000;

export const formatNaira = (kobo: number) =>
  new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(kobo / 100);

/** "1,500.50" or "1500" → kobo; null unless it is a positive amount up to MAX_PRICE with at most 2 decimals. */
export const nairaToKobo = (input: string): number | null => {
  const cleaned = input.replace(/[,\s₦]/g, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, fraction = ""] = cleaned.split(".");
  const kobo = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return kobo > 0 && kobo <= MAX_PRICE ? kobo : null;
};

export interface PricedLine {
  sellerId: string;
  unitPrice: number;
  quantity: number;
}

/** Delivery is charged once per seller in the order, as each ships separately. */
export const orderTotals = (lines: PricedLine[]) => {
  const subtotal = lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const sellers = new Set(lines.map((line) => line.sellerId)).size;
  const shipping = sellers * SHIPPING_PER_SELLER;
  return { subtotal, shipping, total: subtotal + shipping };
};

/** What a seller keeps from a sale after the platform's commission (rounded down to the kobo). */
export const sellerPayout = (gross: number) => gross - Math.ceil((gross * COMMISSION_BPS) / 10_000);
