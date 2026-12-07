export function cacheableOpenApiRequest(request: Request) {
  const url = new URL(request.url);
  return (
    url.pathname === "/api/v1/openapi.json" &&
    !url.search &&
    (request.method === "GET" || request.method === "HEAD") &&
    !["authorization", "cookie", "origin", "range"].some((header) =>
      request.headers.has(header),
    ) &&
    process.env.OCLR_DATA_SOURCE !== "remote"
  );
}
