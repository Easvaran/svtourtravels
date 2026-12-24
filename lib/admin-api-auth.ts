const adminApiPrefixes = [
  "/api/payments",
  "/api/upload",
];

export const requiresAdminForApi = (path: string, method: string) => {
  if (path === "/api/admin" || path.startsWith("/api/admin/")) return true;
  if (path === "/api/enquiry") return method === "GET";
  if (path === "/api/migrate") return true;
  if (adminApiPrefixes.some((prefix) => path.startsWith(prefix))) return true;
  if (path.startsWith("/api/reviews/")) return method !== "GET" && method !== "HEAD";
  if (
    ["/api/vehicles", "/api/tours", "/api/packages", "/api/services"].includes(path) ||
    path.startsWith("/api/vehicles/") ||
    path.startsWith("/api/tours/") ||
    path.startsWith("/api/packages/") ||
    path.startsWith("/api/services/")
  ) {
    return method !== "GET" && method !== "HEAD";
  }
  if (path === "/api/popular-routes" || path.startsWith("/api/popular-routes/")) {
    return method !== "GET" && method !== "HEAD";
  }
  return false;
};
