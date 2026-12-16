const encoder = new TextEncoder();
const cookieName = "admin_auth";
const sessionLifetimeSeconds = 60 * 60 * 24;

const encodeBase64Url = (value: Uint8Array) => {
  let binary = "";
  value.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
};

const decodeBase64Url = (value: string) => {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
};

const getSigningKey = async () => {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("ADMIN_SESSION_SECRET must be configured with at least 32 characters.");
  }
  return globalThis.crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
};

export async function createAdminSessionToken(now = Date.now()) {
  const payload = encodeBase64Url(
    encoder.encode(JSON.stringify({
      subject: "admin",
      expiresAt: Math.floor(now / 1000) + sessionLifetimeSeconds,
    }))
  );
  const signature = await globalThis.crypto.subtle.sign(
    "HMAC",
    await getSigningKey(),
    encoder.encode(payload)
  );
  return `${payload}.${encodeBase64Url(new Uint8Array(signature))}`;
}

export async function verifyAdminSessionToken(token: string | undefined, now = Date.now()) {
  if (!token) return false;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return false;

  try {
    const validSignature = await globalThis.crypto.subtle.verify(
      "HMAC",
      await getSigningKey(),
      decodeBase64Url(signature),
      encoder.encode(payload)
    );
    if (!validSignature) return false;

    const parsed: unknown = JSON.parse(new TextDecoder().decode(decodeBase64Url(payload)));
    if (typeof parsed !== "object" || parsed === null) return false;
    const session = parsed as { subject?: unknown; expiresAt?: unknown };
    return session.subject === "admin" &&
      typeof session.expiresAt === "number" &&
      session.expiresAt > Math.floor(now / 1000);
  } catch {
    return false;
  }
}

export async function hasAdminSession(request: Request) {
  const cookies = request.headers.get("cookie")?.split(";") || [];
  const cookie = cookies
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${cookieName}=`));
  return verifyAdminSessionToken(cookie?.slice(cookieName.length + 1));
}
