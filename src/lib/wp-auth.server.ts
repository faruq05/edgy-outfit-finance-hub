// Bearer-token check for the WordPress REST integration. The token lives in the server environment
// (WORDPRESS_API_KEY), never in the browser bundle. Compared in constant time.
export async function authenticateWordPress(request: Request): Promise<Response | null> {
  const expected = process.env["WORDPRESS_API_KEY"];
  if (!expected) return new Response(JSON.stringify({ ok: false, error: "Server configuration error" }), { status: 500, headers: { "content-type": "application/json" } });

  const match = /^Bearer ([^\s,]+)$/.exec(request.headers.get("authorization") ?? "");
  const token = match?.[1];
  if (!token) return new Response(JSON.stringify({ ok: false, error: "Unauthorized" }), { status: 401, headers: { "content-type": "application/json" } });

  const { createHash, timingSafeEqual } = await import("node:crypto");
  const digest = (v: string) => createHash("sha256").update(v, "utf8").digest();
  if (!timingSafeEqual(digest(token), digest(expected))) {
    return new Response(JSON.stringify({ ok: false, error: "Unauthorized" }), { status: 401, headers: { "content-type": "application/json" } });
  }
  return null;
}
