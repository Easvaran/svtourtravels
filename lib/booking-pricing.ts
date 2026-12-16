export interface TaxiFare {
  billableDistanceKm: number;
  distanceCharge: number;
  allowance: number;
  totalAmount: number;
}

export function calculateTaxiFare(
  distanceMeters: number,
  ratePerKm: number,
  allowance: number
): TaxiFare {
  if (!Number.isFinite(distanceMeters) || distanceMeters <= 0) {
    throw new Error("A valid driving distance is required.");
  }
  if (!Number.isFinite(ratePerKm) || ratePerKm < 0 || !Number.isFinite(allowance) || allowance < 0) {
    throw new Error("Vehicle fare configuration is invalid.");
  }

  const billableDistanceKm = Math.max(130, Math.ceil(distanceMeters / 1000));
  const distanceCharge = Math.round(billableDistanceKm * ratePerKm);
  return {
    billableDistanceKm,
    distanceCharge,
    allowance,
    totalAmount: distanceCharge + allowance,
  };
}

export function calculatePayableAmount(totalAmount: number, paymentType: "advance" | "full") {
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
    throw new Error("A valid booking amount is required.");
  }
  return paymentType === "full" ? totalAmount : Math.round(totalAmount * 0.1);
}

export function normalizeE164Phone(value: string) {
  const normalized = value.replace(/[\s()-]/g, "");
  if (!/^\+[1-9]\d{7,14}$/.test(normalized)) {
    throw new Error("Enter a phone number in international format, such as +14155552671.");
  }
  return normalized;
}
