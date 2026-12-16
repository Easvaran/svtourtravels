import { createHash, randomBytes, timingSafeEqual } from "crypto";

export function createBookingAccessToken() {
  return randomBytes(32).toString("base64url");
}

export function hashBookingAccessToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function hasBookingAccess(token: string, tokenHash: string) {
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(token) || !/^[a-f0-9]{64}$/i.test(tokenHash)) {
    return false;
  }
  const actual = Buffer.from(hashBookingAccessToken(token), "hex");
  const expected = Buffer.from(tokenHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function isClientRequestId(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function isBookingReference(value: string) {
  return /^SVT-[A-F0-9]{16}$/.test(value);
}
