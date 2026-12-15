import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { authenticateWordPress } from "@/lib/wp-auth.server";

const req = (auth?: string) => new Request("https://example.test/api/wp/v1/balances", { headers: auth ? { authorization: auth } : {} });

describe("WordPress API key check", () => {
  const original = process.env["WORDPRESS_API_KEY"];
  beforeEach(() => { process.env["WORDPRESS_API_KEY"] = "test-key-123"; });
  afterEach(() => { if (original === undefined) delete process.env["WORDPRESS_API_KEY"]; else process.env["WORDPRESS_API_KEY"] = original; });

  it("lets the right bearer token through", async () => {
    expect(await authenticateWordPress(req("Bearer test-key-123"))).toBeNull();
  });
  it("refuses a missing or wrong token", async () => {
    expect((await authenticateWordPress(req()))?.status).toBe(401);
    expect((await authenticateWordPress(req("Bearer nope")))?.status).toBe(401);
    expect((await authenticateWordPress(req("Basic test-key-123")))?.status).toBe(401);
  });
  it("fails closed when no key is configured", async () => {
    delete process.env["WORDPRESS_API_KEY"];
    expect((await authenticateWordPress(req("Bearer anything")))?.status).toBe(500);
  });
});
