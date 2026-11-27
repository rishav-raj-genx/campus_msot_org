import { expect, test } from "@playwright/test";

/**
 * Runs only against the production server (project "production"). P3-AC-4: the /dev gallery and
 * its shells do not exist in a production build.
 */
test.describe("production build", () => {
  for (const path of ["/dev", "/dev/components", "/dev/shells", "/dev/shells/member"]) {
    test(`${path} returns 404`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(404);
      await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
      await expect(page.getByText("DEV SAMPLE")).toHaveCount(0);
    });
  }

  test("unknown routes use the global not-found page with noindex", async ({ page }) => {
    const response = await page.goto("/this-route-does-not-exist");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("link", { name: "Go to the home page" })).toHaveAttribute(
      "href",
      "/",
    );
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
  });

  test("no shell is mounted on the zone roots yet", async ({ page }) => {
    for (const path of ["/app", "/admin", "/hq"]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(page.getByRole("link", { name: "Skip to main content" })).toHaveCount(0);
    }
  });
});
