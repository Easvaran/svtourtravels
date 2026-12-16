import { createHmac, timingSafeEqual } from "crypto";

const isHexDigest = (value: string) => /^[a-f0-9]{64}$/i.test(value);

const matchesHmac = (body: string, signature: string, secret: string) => {
  if (!isHexDigest(signature)) return false;
  const expected = createHmac("sha256", secret).update(body).digest();
  const received = Buffer.from(signature, "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
};

export function verifyCheckoutSignature(orderId: string, paymentId: string, signature: string, secret: string) {
  return matchesHmac(`${orderId}|${paymentId}`, signature, secret);
}

export function verifyWebhookSignature(rawBody: string, signature: string, secret: string) {
  return matchesHmac(rawBody, signature, secret);
}
