import { describe, expect, it } from "vitest";

import { MAX_EXTERNAL_URL_LENGTH, parseSafeExternalUrl, safeExternalUrlSchema } from "./index";

describe("parseSafeExternalUrl", () => {
  it("accepts https URLs and normalises them", () => {
    const result = parseSafeExternalUrl("  https://GitHub.com/msot-demo-001?tab=repos  ");
    expect(result).toMatchObject({
      ok: true,
      href: "https://github.com/msot-demo-001?tab=repos",
      hostname: "github.com",
    });
  });

  it.each([
    ["javascript:alert(1)", "not_https"],
    ["JaVaScRiPt:alert(1)", "not_https"],
    ["data:text/html;base64,PHNjcmlwdD4=", "not_https"],
    ["http://example.com", "not_https"],
    ["ftp://example.com/file", "not_https"],
    ["vbscript:msgbox(1)", "not_https"],
    ["file:///etc/passwd", "not_https"],
    ["https://user:pass@example.com", "credentials"],
    ["https://user@example.com", "credentials"],
    ["https://:pass@example.com", "credentials"],
    ["java\tscript:alert(1)", "invalid"],
    ["https://exa mple.com", "invalid"],
    ["https://example.com/\u0000", "invalid"],
    ["//example.com", "invalid"],
    ["/relative/path", "invalid"],
    ["not a url", "invalid"],
    ["", "empty"],
    ["   ", "empty"],
  ])("rejects %j (%s)", (input, reason) => {
    expect(parseSafeExternalUrl(input)).toEqual({ ok: false, reason });
  });

  it("rejects non-strings and over-long URLs", () => {
    expect(parseSafeExternalUrl(undefined)).toEqual({ ok: false, reason: "empty" });
    expect(parseSafeExternalUrl(42)).toEqual({ ok: false, reason: "empty" });
    const long = `https://example.com/${"a".repeat(MAX_EXTERNAL_URL_LENGTH)}`;
    expect(parseSafeExternalUrl(long)).toEqual({ ok: false, reason: "too_long" });
    const atLimit = `https://example.com/${"a".repeat(MAX_EXTERNAL_URL_LENGTH - 20)}`;
    expect(atLimit).toHaveLength(MAX_EXTERNAL_URL_LENGTH);
    expect(parseSafeExternalUrl(atLimit).ok).toBe(true);
  });
});

describe("safeExternalUrlSchema", () => {
  it("returns the normalised href or a user-facing message", () => {
    expect(safeExternalUrlSchema.parse("https://Example.com")).toBe("https://example.com/");
    const failed = safeExternalUrlSchema.safeParse("http://example.com");
    expect(failed.success).toBe(false);
    expect(failed.error?.issues[0]?.message).toBe(
      "Only secure links starting with https:// are allowed.",
    );
  });
});
