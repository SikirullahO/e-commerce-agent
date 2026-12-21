import { describe, expect, it } from "vitest";
import { formatNaira, nairaToKobo, orderTotals, SHIPPING_PER_SELLER, sellerPayout } from "@/lib/money";

describe("nairaToKobo", () => {
  it.each([
    ["12500", 1_250_000],
    ["12,500.50", 1_250_050],
    ["₦ 99.5", 9_950],
    ["0.01", 1],
  ])("reads %s", (input, kobo) => expect(nairaToKobo(input)).toBe(kobo));

  it.each(["", "0", "-5", "1.234", "abc", "1e5", "12.5.0"])("refuses %s", (input) => expect(nairaToKobo(input)).toBeNull());
});

describe("orderTotals", () => {
  it("charges delivery once per seller", () => {
    const totals = orderTotals([
      { sellerId: "a", unitPrice: 1_000_00, quantity: 2 },
      { sellerId: "a", unitPrice: 500_00, quantity: 1 },
      { sellerId: "b", unitPrice: 250_00, quantity: 4 },
    ]);
    expect(totals).toEqual({ subtotal: 3_500_00, shipping: 2 * SHIPPING_PER_SELLER, total: 3_500_00 + 2 * SHIPPING_PER_SELLER });
  });

  it("is zero for an empty cart", () => expect(orderTotals([])).toEqual({ subtotal: 0, shipping: 0, total: 0 }));
});

describe("sellerPayout", () => {
  it("keeps 95% and never pays out a fraction of a kobo too much", () => {
    expect(sellerPayout(10_000_00)).toBe(9_500_00);
    expect(sellerPayout(1)).toBe(0);
    expect(sellerPayout(33)).toBe(31);
  });
});

it("formats naira", () => expect(formatNaira(1_250_050)).toMatch(/12,500\.5/));
