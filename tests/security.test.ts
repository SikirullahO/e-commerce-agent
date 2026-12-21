import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { clientIpFrom } from "@/lib/http";
import { hashPassword, verifyPassword } from "@/lib/password";
import { safeNext } from "@/lib/safe-next";
import { validWebhookSignature } from "@/services/paystack";

describe("passwords", () => {
  it("verifies the right password only", async () => {
    const stored = await hashPassword("correct horse");
    expect(stored).toMatch(/^scrypt\$/);
    expect(stored).not.toContain("correct horse");
    await expect(verifyPassword("correct horse", stored)).resolves.toBe(true);
    await expect(verifyPassword("wrong horse", stored)).resolves.toBe(false);
  });

  it("salts each hash", async () => {
    expect(await hashPassword("same")).not.toBe(await hashPassword("same"));
  });

  it("rejects a malformed stored value", async () => {
    await expect(verifyPassword("x", "plain-text")).resolves.toBe(false);
  });
});

describe("where to go after sign-in", () => {
  it.each([
    ["/cart", "/cart"],
    ["/products/x?y=1", "/products/x?y=1"],
    ["//evil.com", "/"],
    ["/\t/evil.com", "/"],
    ["/\n/evil.com", "/"],
    ["/\\evil.com", "/"],
    ["https://evil.com", "/"],
    ["", "/"],
  ])("%j goes to %j", (input, expected) => expect(safeNext(input)).toBe(expected));
});

describe("caller address", () => {
  it("ignores what the client put first in X-Forwarded-For", () => {
    expect(clientIpFrom(new Headers({ "x-forwarded-for": "1.2.3.4, 9.9.9.9" }))).toBe("9.9.9.9");
    expect(clientIpFrom(new Headers({ "x-real-ip": "8.8.8.8", "x-forwarded-for": "1.2.3.4" }))).toBe("8.8.8.8");
  });
});

describe("Paystack webhook signature", () => {
  const key = "sk_test_example";
  const body = JSON.stringify({ event: "charge.success", data: { reference: "SA-1" } });
  const sign = (text: string) => createHmac("sha512", key).update(text).digest("hex");

  it("accepts Paystack's signature", () => expect(validWebhookSignature(body, sign(body), key)).toBe(true));
  it("rejects a changed body", () => expect(validWebhookSignature(body.replace("SA-1", "SA-2"), sign(body), key)).toBe(false));
  it("rejects a missing signature or key", () => {
    expect(validWebhookSignature(body, null, key)).toBe(false);
    expect(validWebhookSignature(body, sign(body), "")).toBe(false);
  });
});
