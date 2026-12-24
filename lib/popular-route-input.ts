export type PopularRouteStatus = "active" | "inactive";

export const makePopularRouteKey = (from: string, to: string) =>
  `${from.trim().toLowerCase()}|${to.trim().toLowerCase()}`;

export const normalizePopularRouteInput = (input: unknown) => {
  if (typeof input !== "object" || input === null) {
    return { error: "A route object is required." } as const;
  }

  const body = input as Record<string, unknown>;
  const from = typeof body.from === "string" ? body.from.trim() : "";
  const to = typeof body.to === "string" ? body.to.trim() : "";
  const status = body.status === undefined ? "active" : body.status;
  const sortOrder = body.sortOrder === undefined ? 0 : Number(body.sortOrder);

  if (!from || !to) return { error: "Origin and destination are required." } as const;
  if (from.length > 100 || to.length > 100) {
    return { error: "Origin and destination must be 100 characters or fewer." } as const;
  }
  if (from.toLowerCase() === to.toLowerCase()) {
    return { error: "Origin and destination must be different." } as const;
  }
  if (status !== "active" && status !== "inactive") {
    return { error: "Choose a valid route status." } as const;
  }
  if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 9999) {
    return { error: "Display order must be a whole number from 0 to 9999." } as const;
  }

  return {
    value: {
      from,
      to,
      routeKey: makePopularRouteKey(from, to),
      status: status as PopularRouteStatus,
      sortOrder,
    },
  } as const;
};