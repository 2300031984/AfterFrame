import { expect, test } from "@playwright/test";

test("old tools routes are gone", async ({ request }) => {
  for (const path of ["/tools", "/tools/tweet", "/tools/code"]) {
    expect((await request.get(path, { maxRedirects: 0 })).status()).toBe(404);
  }
});

test("Image Studio filters tools and restores the full collection using the keyboard", async ({ page }) => {
  await page.goto("/imagestudio");
  const tools = page.getByRole("region", { name: "Creative tools" });
  const search = page.getByRole("searchbox", { name: "Find a creative tool" });
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to tools" })).toBeFocused();
  await expect(tools.getByRole("heading")).toHaveCount(3);
  await expect(tools.getByRole("link", { name: "Open Tweet Studio" })).toBeVisible();
  await expect(tools.getByRole("link")).toHaveCount(3);

  await search.fill("snippets");
  await tools.getByRole("link", { name: "Open Code Studio" }).click();
  await expect(page).toHaveURL("/imagestudio/codestudio");
  await page.getByRole("link", { name: "Back to Tools" }).click();
  await expect(page).toHaveURL("/imagestudio");

  await search.fill("  TWITTER  ");
  await expect(tools.getByRole("heading", { name: "Tweet Studio" })).toBeVisible();
  await expect(tools.getByRole("heading", { name: "Screenshot Studio" })).toHaveCount(0);
  await expect(tools.getByRole("link", { name: "Open Tweet Studio" })).toBeVisible();
  await expect(tools.getByRole("link")).toHaveCount(1);
  await search.fill("frame");
  await expect(tools.getByRole("heading", { name: "Screenshot Studio" })).toBeVisible();
  await search.fill("no such tool");
  await expect(tools.getByRole("heading", { name: "No tools found" })).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).focus();
  await page.keyboard.press("Enter");
  await expect(search).toBeFocused();
  await expect(tools.getByRole("heading")).toHaveCount(3);
  await search.press("Tab");
  const open = tools.getByRole("link", { name: "Open Screenshot Studio" });
  await expect(open).toBeFocused();
  await open.press("Enter");
  await expect(page).toHaveURL("/imagestudio/screenshotstudio");
  await page.goBack();
  await expect(page).toHaveURL("/imagestudio");
  await page.goForward();
  await expect(page).toHaveURL("/imagestudio/screenshotstudio");
  await page.getByRole("link", { name: "Back to Image Studio" }).click();
  await expect(page).toHaveURL("/imagestudio");
  await page.setViewportSize({ width: 320, height: 720 });
  await page.getByText("by afterframe.", { exact: true }).click();
  await expect(page).toHaveURL("/");
});

test("Image Studio fits all specified widths and displays all three local previews", async ({ page }) => {
  await page.goto("/imagestudio");
  const images = page.getByRole("region", { name: "Creative tools" }).getByRole("img");
  await expect(images).toHaveCount(3);
  for (const width of [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: width <= 430 ? 844 : 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    for (const image of await images.all()) {
      await image.scrollIntoViewIfNeeded();
      expect(await image.evaluate(async (element: HTMLImageElement) => {
        await element.decode();
        return element.naturalWidth;
      })).toBeGreaterThan(0);
    }
  }
  await page.goto("/studio/screenshotstudio");
  await expect(page).toHaveURL("/imagestudio/screenshotstudio");
  await expect(page.getByRole("heading", { name: "Style your screenshot." })).toBeVisible();
});
