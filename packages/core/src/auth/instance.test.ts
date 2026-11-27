import { describe, expect, it } from "vitest";

import { AuthConfigError, createAuth, hashIpAddress } from "./instance";

import type { getDb } from "@campus-msot/db";

describe("createAuth", () => {
  it("refuses a missing or short secret instead of using Better Auth's built-in fallback", () => {
    // getDb() never connects eagerly; the secret check runs before anything else.
    const base = { baseURL: "http://localhost:3000", nodeEnv: "development" as const };
    for (const secret of ["", "short-secret", "x".repeat(31)]) {
      expect(() => createAuth({ ...base, db: lazyDb(), secret })).toThrow(AuthConfigError);
    }
  });

  it("never echoes the secret in the error", () => {
    try {
      createAuth({
        db: lazyDb(),
        secret: "leaky-but-short",
        baseURL: "http://localhost:3000",
        nodeEnv: "test",
      });
    } catch (error) {
      expect(String(error)).not.toContain("leaky-but-short");
      return;
    }
    throw new Error("expected createAuth to throw");
  });
});

describe("hashIpAddress", () => {
  it("is a keyed, deterministic digest that does not reveal the address", () => {
    const secret = "s".repeat(32);
    const a = hashIpAddress(secret, "203.0.113.7");
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(a).toBe(hashIpAddress(secret, "203.0.113.7"));
    expect(a).not.toBe(hashIpAddress(secret, "203.0.113.8"));
    expect(a).not.toBe(hashIpAddress("t".repeat(32), "203.0.113.7"));
  });
});

/** A database handle that is never used: createAuth must fail before touching it. */
function lazyDb(): ReturnType<typeof getDb> {
  return new Proxy({} as ReturnType<typeof getDb>, {
    get() {
      throw new Error("the database must not be touched");
    },
  });
}
