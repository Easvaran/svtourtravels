export const WHATSAPP_RETRY_DELAY_MS = 5 * 60 * 1000;

export function isWhatsAppRetryable(
  status: string,
  lastAttemptAt: Date | string | null | undefined,
  now = Date.now()
) {
  if (status === "pending" || status === "failed") return true;
  if (status !== "sending" || !lastAttemptAt) return false;

  const lastAttemptTime = new Date(lastAttemptAt).getTime();
  return Number.isFinite(lastAttemptTime) &&
    lastAttemptTime <= now - WHATSAPP_RETRY_DELAY_MS;
}

export function getWhatsAppRetryCutoff(now = Date.now()) {
  return new Date(now - WHATSAPP_RETRY_DELAY_MS);
}
