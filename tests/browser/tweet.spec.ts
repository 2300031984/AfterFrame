import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import ts from "typescript";
import { LONG_POST, MEDIA_POST } from "../fixtures/tweet-posts";

test("Tweet Studio opens from discovery, keeps a local sample and preserves the theme", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", request => requests.push(request.url()));
  await page.goto("/imagestudio");
  await page.getByRole("link", { name: "Open Tweet Studio" }).click();
  await expect(page).toHaveURL("/imagestudio/tweetstudio");
  await expect(page.getByRole("heading", { name: "Tweet Studio" })).toBeVisible();
  const canvas = page.getByTestId("tweet-render-canvas");
  await expect(canvas).toBeVisible();
  await expect(page.getByRole("article", { name: "Sample post content" })).toContainText("Good ideas deserve better frames.");
  const before = await canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL());
  const theme = page.getByRole("button", { name: "Dark mode" });
  await theme.click();
  await expect(page.locator("#studio-workspace")).toHaveCSS("color-scheme", "dark");
  expect(await canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL())).toBe(before);
  await page.getByRole("link", { name: "Back to Tools" }).click();
  await expect(page).toHaveURL("/imagestudio");
  await expect(page.locator("#studio-workspace")).toHaveCSS("color-scheme", "dark");
  await page.getByRole("link", { name: "Open Tweet Studio" }).click();
  await expect(theme).toHaveAttribute("aria-pressed", "true");
  expect(requests.filter(url => /https:\/\/(?:api\.fxtwitter\.com|publish\.x\.com|pbs\.twimg\.com)/.test(url))).toEqual([]);
});

test("Tweet Studio fits all requested widths and keeps logical preview dimensions stable", async ({ page }) => {
  await page.goto("/imagestudio/tweetstudio");
  const canvas = page.getByTestId("tweet-render-canvas");
  await expect(canvas).toBeVisible();
  const dimensions = await canvas.evaluate((el: HTMLCanvasElement) => [el.width, el.height]);
  const input = page.getByRole("textbox", { name: "X post URL" });
  const load = page.getByRole("button", { name: "Load post" });
  const enabled = process.env.NEXT_PUBLIC_ENABLE_EXPERIMENTAL_TWEET_RETRIEVAL !== "false";
  await expect(input).toHaveCount(enabled ? 1 : 0);
  if (enabled) {
    await expect(load).toBeDisabled();
    const bounds = (await load.boundingBox())!;
    await page.mouse.move(bounds.x + 10, bounds.y + 10);
    await expect.poll(async () => Number(await load.locator("ellipse").last().getAttribute("rx"))).toBeGreaterThan(0);
    await page.mouse.move(0, 0);
  }
  const focusOrder = [
    page.getByRole("link", { name: "Skip to preview" }),
    page.getByRole("link", { name: "Back to Tools" }),
    page.getByRole("link", { name: "Back to Afterframe" }),
    page.getByRole("button", { name: "Dark mode" }),
    page.getByRole("button", { name: "More settings", exact: true }),
    page.getByRole("button", { name: "Export" }),
    ...(enabled ? [input, load] : []),
    page.getByLabel("Composition preview", { exact: true }),
  ];
  for (const element of focusOrder) {
    await page.keyboard.press("Tab");
    await expect(element).toBeFocused();
    if (element === input) await input.fill("https://x.com/ada/status/123");
  }
  for (const [width, height] of [[320, 720], [375, 812], [390, 844], [430, 932], [768, 1024], [1024, 768], [1280, 800], [1366, 768], [1440, 900], [1920, 1080], [844, 390], [667, 320]]) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expect(canvas).toBeVisible();
    if (enabled) await expect(load).toBeInViewport();
    if (width === 1920) {
      await expect.poll(async () => (await canvas.boundingBox())!.width).toBeGreaterThanOrEqual(dimensions[0] * 0.95);
      const moo = await page.getByRole("button", { name: "Dismiss mascot message" }).boundingBox();
      expect(moo!.y + moo!.height).toBeGreaterThan(height - 32);
    }
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeLessThanOrEqual(width);
    expect(box!.width / box!.height).toBeCloseTo(dimensions[0] / dimensions[1], 1);
    expect(await canvas.evaluate((el: HTMLCanvasElement) => [el.width, el.height])).toEqual(dimensions);
    await expect.poll(async () => {
      const boxes = await Promise.all([
        page.locator("header").boundingBox(),
        ...(enabled ? [load.boundingBox()] : []),
        canvas.boundingBox(),
        page.getByTestId("tweet-composition-dimensions").boundingBox(),
        page.getByRole("group", { name: "Composition customization" }).boundingBox(),
      ]);
      return boxes.every((box, index) => {
        if (!box || box.y < 0 || box.y + box.height > height + 1) return false;
        if (index === 0) return true;
        const previous = boxes[index - 1]!;
        return previous.y + previous.height <= box.y + 1 || previous.x + previous.width <= box.x + 1;
      });
    }).toBe(true);
    const navigation = (await page.getByRole("navigation", { name: "Tweet Studio navigation" }).boundingBox())!;
    const theme = (await page.getByRole("button", { name: "Dark mode" }).boundingBox())!;
    expect(navigation.x + navigation.width).toBeLessThanOrEqual(theme.x + 1);

    for (const [label, dialogName] of [
      ["Choose background", "Background picker"],
      ["More settings", "More settings"],
    ] as const) {
      const trigger = page.getByRole("button", { name: label, exact: true });
      await expect(trigger).toBeInViewport();
      await trigger.click();
      const panel = page.getByRole("dialog", { name: dialogName });
      await expect(panel).toBeVisible();
      const bounds = await panel.boundingBox();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.y).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width + 1);
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(height + 1);
      await page.keyboard.press("Escape");
      await expect(trigger).toBeFocused();
    }
  }
});

test("phone preview can be inspected at full size without changing the output", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/imagestudio/tweetstudio");
  const canvas = page.getByTestId("tweet-render-canvas");
  const stage = page.getByLabel("Composition preview", { exact: true });
  await page.getByRole("button", { name: "View at 100%" }).click();
  await expect.poll(async () => (await canvas.boundingBox())!.width).toBe(848);
  await expect.poll(() => stage.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Fit preview" }).click();
  await expect.poll(async () => (await canvas.boundingBox())!.width).toBeLessThan(390);
  await expect(page.getByTestId("tweet-composition-dimensions")).toContainText("848 × 429 px");
  await page.getByRole("button", { name: "More settings" }).click();
  await page.getByRole("button", { name: "9:16" }).click();
  await page.keyboard.press("Escape");
  await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) => element.width * 16 - element.height * 9)).toBe(0);
  await expect(page.getByRole("group", { name: "Composition customization" })).toBeInViewport();
});

test("the browser renderer draws long posts and local media deterministically", async ({ page }, testInfo) => {
  // Serve only the renderer's real TypeScript modules through Playwright, keeping fixtures off production routes.
  const modules = new Set([
    "app/imagestudio/tweetstudio/renderer", "app/imagestudio/tweetstudio/card-layout", "app/imagestudio/tweetstudio/editor-state",
    "app/imagestudio/tweetstudio/post-data", "app/imagestudio/tweetstudio/media", "app/studio/canvas-primitives", "app/studio/style-presets",
  ]);
  await page.route("**/__tweet-fixture/**", async route => {
    const path = new URL(route.request().url()).pathname.slice("/__tweet-fixture/".length);
    if (!modules.has(path)) return route.abort();
    const source = await readFile(join(process.cwd(), `${path}.ts`), "utf8");
    const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
    await route.fulfill({ contentType: "text/javascript", body: js });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/imagestudio/tweetstudio");
  await expect(page.getByTestId("tweet-render-canvas")).toBeVisible();
  const result = await page.evaluate(async ({ long, media }) => {
    const moduleBase = `${location.origin}/__tweet-fixture/app/imagestudio/tweetstudio`;
    const { renderTweetComposition, loadTweetFonts } = await import(`${moduleBase}/renderer`) as typeof import("../../app/imagestudio/tweetstudio/renderer");
    const { createTweetEditorState } = await import(`${moduleBase}/editor-state`) as typeof import("../../app/imagestudio/tweetstudio/editor-state");
    const { decodeTweetAssets } = await import(`${moduleBase}/media`) as typeof import("../../app/imagestudio/tweetstudio/media");
    await loadTweetFonts();
    const results = [];
    for (const [name, post] of [["long", long], ["media", media]] as const) {
      const state = createTweetEditorState(post);
      const assets = await decodeTweetAssets(post, new AbortController().signal);
      const canvas = document.createElement("canvas");
      const rendered = renderTweetComposition(canvas, post, state.composition, assets);
      const first = canvas.toDataURL();
      renderTweetComposition(canvas, post, state.composition, assets);
      const deterministic = canvas.toDataURL() === first;
      const highResolution = document.createElement("canvas");
      const high = renderTweetComposition(highResolution, post, { ...state.composition, appearance: "dark" }, assets, { scale: 2, maxSide: 4096 });
      const darkPixel = Array.from(highResolution.getContext("2d")!.getImageData(2 * (state.composition.padding + 10), 2 * (state.composition.padding + Math.floor(high.cardHeight / 2)), 1, 1).data);
      const highDimensions = [highResolution.width, highResolution.height];
      highResolution.width = 0;
      highResolution.height = 0;
      canvas.id = `fixture-${name}`;
      document.body.append(canvas);
      results.push({ name, ...rendered, mediaCount: assets.media.length, failed: assets.failed, deterministic, highDimensions, darkPixel });
    }
    return results;
  }, { long: LONG_POST, media: MEDIA_POST });
  expect(result[0].height).toBeGreaterThan(700);
  expect(result[1].mediaCount).toBe(2);
  for (const entry of result) {
    expect(entry.failed).toBe(false);
    expect(entry.deterministic).toBe(true);
    expect(entry.highDimensions).toEqual([entry.width * 2, entry.height * 2]);
    expect(entry.darkPixel).toEqual([40, 38, 36, 255]);
    await page.locator(`#fixture-${entry.name}`).screenshot({ path: testInfo.outputPath(`${entry.name}-post.png`) });
  }
});

test("customization renders real canvas pixels, preserves samples and resets appearance", async ({ page }) => {
  await page.goto("/imagestudio/tweetstudio");
  const canvas = page.getByTestId("tweet-render-canvas");
  await expect(canvas).toBeVisible();
  const pixel = (x: number, y: number) => canvas.evaluate((el: HTMLCanvasElement, point) => Array.from(el.getContext("2d")!.getImageData(point.x, point.y, 1, 1).data), { x, y });
  const size = () => canvas.evaluate((el: HTMLCanvasElement) => [el.width, el.height]);
  const initial = await size();
  const openBg = () => page.getByRole("button", { name: "Choose background", exact: true }).click();
  const openMore = () => page.getByRole("button", { name: "More settings", exact: true }).click();
  const selectSample = async (id: string) => {
    await openMore();
    await page.getByRole("button", { name: id === "sample-long-post" ? "Long post" : "With media" }).click();
    await page.keyboard.press("Escape");
  };

  await page.getByRole("button", { name: "Dark", exact: true }).click();
  await expect.poll(() => pixel(75, 136)).toEqual([40, 38, 36, 255]);
  await page.getByRole("switch", { name: "Background" }).click();
  await expect.poll(() => pixel(0, 0)).toEqual([0, 0, 0, 0]);
  await page.getByRole("switch", { name: "Background" }).click();
  await expect.poll(async () => (await pixel(0, 0))[3]).toBe(255);
  await page.getByRole("switch", { name: "Background" }).click();
  await expect.poll(() => pixel(0, 0)).toEqual([0, 0, 0, 0]);
  await openMore();
  await page.getByRole("checkbox", { name: "Card shadow" }).uncheck();
  await expect.poll(() => pixel(64, 64)).toEqual([0, 0, 0, 0]);
  await page.getByRole("slider", { name: "Corner radius" }).fill("0");
  await expect.poll(() => pixel(64, 64)).toEqual([251, 248, 243, 255]);
  await page.getByRole("slider", { name: "Corner radius" }).fill("20");
  await page.getByRole("checkbox", { name: "Card shadow" }).check();
  await page.keyboard.press("Escape");
  await openBg();
  await page.getByRole("button", { name: "Warm Peach gradient" }).click();
  await expect.poll(async () => (await pixel(0, 0))[3]).toBe(255);
  expect(await pixel(0, 0)).not.toEqual(await pixel(initial[0] - 1, initial[1] - 1));
  let releaseArtwork!: () => void;
  const artworkReady = new Promise<void>(resolve => { releaseArtwork = resolve; });
  await page.route("**/images/horizon.webp", async route => {
    await artworkReady;
    await route.continue();
  });
  const artworkRequest = page.waitForRequest("**/images/horizon.webp");
  await page.getByRole("button", { name: "Horizon", exact: true }).click();
  await artworkRequest;
  await page.getByRole("button", { name: "Peach solid" }).click();
  const artworkResponse = page.waitForResponse("**/images/horizon.webp");
  releaseArtwork();
  await (await artworkResponse).finished();
  await expect.poll(() => pixel(0, 0)).toEqual([239, 215, 192, 255]);
  await page.getByRole("button", { name: "Custom background color" }).click();
  await page.getByRole("textbox", { name: "Color hex value" }).fill("#123456");
  await expect.poll(() => pixel(0, 0)).toEqual([18, 52, 86, 255]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Custom background color" })).toBeFocused();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "128", exact: true }).click();
  await expect.poll(size).toEqual(initial.map(value => value + 128));
  await openMore();
  for (const ratio of ["1:1", "4:5", "16:9", "9:16"]) {
    await page.getByRole("button", { name: ratio, exact: true }).click();
    const [w, h] = ratio.split(":").map(Number);
    await expect.poll(async () => { const [width, height] = await size(); return width * h - height * w; }).toBe(0);
  }
  await page.keyboard.press("Escape");
  await selectSample("sample-long-post");
  const article = page.getByRole("article", { name: "Sample post content" });
  await expect(article).toContainText("0 Replies");
  await openMore();
  await page.getByRole("checkbox", { name: "Engagement metrics" }).uncheck();
  await expect(article).not.toContainText("0 Replies");
  await expect(article).toContainText("Jan 1, 2026");
  await page.getByRole("checkbox", { name: "Timestamp" }).uncheck();
  await expect(article).not.toContainText("Jan 1, 2026");
  await page.getByRole("slider", { name: "Corner radius" }).fill("0");
  await page.getByRole("checkbox", { name: "Card shadow" }).uncheck();
  await page.keyboard.press("Escape");
  await selectSample("sample-local-media");
  await expect(article).toContainText("Geometric horizon");
  await openMore();
  await page.getByRole("checkbox", { name: "Attached media" }).uncheck();
  await expect(article).not.toContainText("Geometric horizon");
  await expect(page.getByText(/partial representation/)).toBeVisible();
  await page.keyboard.press("Escape");
  const input = page.getByRole("textbox", { name: "X post URL" });
  const retrievalEnabled = process.env.NEXT_PUBLIC_ENABLE_EXPERIMENTAL_TWEET_RETRIEVAL !== "false";
  await expect(input).toHaveCount(retrievalEnabled ? 1 : 0);
  if (retrievalEnabled) await input.fill("https://x.com/afterframe/status/123");
  await openMore();
  await page.getByRole("button", { name: "Reset appearance" }).click();
  if (retrievalEnabled) await expect(input).toHaveValue("https://x.com/afterframe/status/123");
  else await expect(input).toHaveCount(0);
  await expect(page.getByRole("button", { name: "With media" })).toHaveAttribute("aria-pressed", "true");
  await expect(article).toContainText("Geometric horizon");
  await expect(page.getByRole("checkbox", { name: "Card shadow" })).toBeChecked();
  await expect(page.getByRole("slider", { name: "Corner radius" })).toHaveValue("20");
});


test("high-DPI preview preserves the logical composition and sharpens its raster", async ({ browser, baseURL, browserName }, testInfo) => {
  const logicalSizes: string[] = [];
  const cssSizes: number[][] = [];
  const backingSizes: number[][] = [];
  for (const deviceScaleFactor of [1, 2, 3]) {
    const context = await browser.newContext({ baseURL, viewport: { width: 1366, height: 768 }, deviceScaleFactor });
    try {
      const page = await context.newPage();
      await page.goto("/imagestudio/tweetstudio");
      const canvas = page.getByTestId("tweet-render-canvas");
      const caption = page.getByTestId("tweet-composition-dimensions");
      await expect(canvas).toBeVisible();
      const logical = (await caption.innerText()).match(/(\d+) × (\d+) px/)!;
      const width = Number(logical[1]), height = Number(logical[2]);
      const actual = await canvas.evaluate((el: HTMLCanvasElement) => [el.width, el.height]);
      expect(actual).toEqual([width * deviceScaleFactor, height * deviceScaleFactor]);
      logicalSizes.push(logical[0]);
      const box = (await canvas.boundingBox())!;
      cssSizes.push([box.width, box.height]);
      backingSizes.push(actual);
      const before = await canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL());
      await page.getByRole("button", { name: "Dark mode" }).click();
      expect(await canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL())).toBe(before);
      await page.screenshot({ path: testInfo.outputPath(`laptop-dpr-${deviceScaleFactor}.png`) });
      await page.setViewportSize({ width: 844, height: 390 });
      await expect(caption).toContainText(logical[0]);
      await expect.poll(async () => {
        const preview = (await canvas.boundingBox())!;
        const size = (await caption.boundingBox())!;
        return preview.y + preview.height <= size.y + 1;
      }).toBe(true);
      expect(await canvas.evaluate((el: HTMLCanvasElement) => [el.width, el.height])).toEqual(actual);
      await page.screenshot({ path: testInfo.outputPath(`landscape-dpr-${deviceScaleFactor}.png`) });
      if (deviceScaleFactor === 1 && browserName === "chromium") {
        const cdp = await context.newCDPSession(page);
        // CDP changes DPR silently when the viewport is identical. Model a display move with a resize.
        await cdp.send("Emulation.setDeviceMetricsOverride", { width: 843, height: 390, deviceScaleFactor: 2, mobile: false });
        await expect.poll(() => page.evaluate(() => window.devicePixelRatio)).toBe(2);
        await expect.poll(() => canvas.evaluate((el: HTMLCanvasElement) => [el.width, el.height])).toEqual(actual.map(value => value * 2));
        await expect(caption).toContainText(logical[0]);
        await cdp.detach();
      }
      if (deviceScaleFactor === 3) {
        await page.getByRole("button", { name: "More settings", exact: true }).click();
        await page.getByRole("button", { name: "Long post" }).click();
        await page.keyboard.press("Escape");
        const stage = page.getByLabel("Composition preview", { exact: true });
        await expect.poll(() => stage.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
        await page.getByRole("button", { name: "View at 100%" }).click();
        await expect.poll(() => stage.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
        await page.getByRole("button", { name: "Fit preview" }).click();
        await expect(caption).toBeInViewport();
        await page.getByRole("button", { name: "More settings", exact: true }).click();
        await page.getByRole("button", { name: "9:16", exact: true }).click();
        await expect.poll(async () => canvas.evaluate((el: HTMLCanvasElement) => el.width * 16 - el.height * 9)).toBe(0);
        const raster = await canvas.evaluate((el: HTMLCanvasElement) => [el.width, el.height]);
        expect(Math.max(...raster)).toBeLessThanOrEqual(3600);
      }
    } finally {
      await context.close();
    }
  }
  expect(logicalSizes.every(size => size === logicalSizes[0])).toBe(true);
  expect(cssSizes.every(size => size[0] === cssSizes[0][0] && size[1] === cssSizes[0][1])).toBe(true);
  expect(backingSizes[1]).toEqual(backingSizes[0].map(value => value * 2));
});

test("Tweet Studio exports valid PNG and JPEG at 1x/2x/3x, preserves alpha, and copies to clipboard", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __copiedMime?: string; __denyClipboard?: boolean }).__copiedMime = "";
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        write: async (items: ClipboardItem[]) => {
          if ((window as unknown as { __denyClipboard?: boolean }).__denyClipboard) {
            throw new DOMException("Permission denied", "NotAllowedError");
          }
          const blob = await items[0].getType("image/png");
          (window as unknown as { __copiedMime?: string }).__copiedMime = `${blob.type}:${blob.size}`;
        },
      },
    });
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/imagestudio/tweetstudio");
  await expect(page.getByTestId("tweet-render-canvas")).toBeVisible();

  // Switch to Transparent background + Dark card + 16:9 ratio
  await page.getByRole("button", { name: "Dark", exact: true }).click();
  await page.getByRole("switch", { name: "Background" }).click();
  const autoHeight = await page.getByTestId("tweet-render-canvas").evaluate((canvas: HTMLCanvasElement) => canvas.height);
  await page.getByRole("button", { name: "More settings", exact: true }).click();
  await page.getByRole("button", { name: "16:9", exact: true }).click();
  await page.keyboard.press("Escape");

  await expect(page.getByTestId("tweet-composition-dimensions")).toContainText("848 × 477 px");
  const captionText = await page.getByTestId("tweet-composition-dimensions").textContent();
  const match = captionText?.match(/(\d+)\s*×\s*(\d+)\s*px/);
  expect(match).not.toBeNull();
  const logicalW = Number(match![1]);
  const logicalH = Number(match![2]);

  await page.getByRole("button", { name: "Export" }).click();
  await expect(page.getByRole("heading", { name: "Export image" })).toBeVisible();

  async function decodeDownload(downloadPromise: Promise<import("@playwright/test").Download>) {
    const dl = await downloadPromise;
    const stream = await dl.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    const buf = Buffer.concat(chunks);
    const mime = dl.suggestedFilename().endsWith(".png") ? "image/png" : "image/jpeg";
    const info = await page.evaluate(async ({ bytes, type, autoHeight }) => {
      const blob = new Blob([new Uint8Array(bytes)], { type });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.src = url;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const corner = Array.from(ctx.getImageData(1, 1, 1, 1).data);
      const firstControl = Array.from(ctx.getImageData(80, (c.height - autoHeight) / 2 + 82, 1, 1).data);
      URL.revokeObjectURL(url);
      c.width = 0; c.height = 0;
      return { w: img.naturalWidth, h: img.naturalHeight, corner, firstControl };
    }, { bytes: Array.from(buf), type: mime, autoHeight });
    return { filename: dl.suggestedFilename(), bytes: buf, ...info };
  }

  // 1x PNG (transparent corner alpha === 0)
  const png1 = await decodeDownload(
    Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PNG" }).click()]).then(([d]) => d)
  );
  expect(png1.filename).toBe("afterframe-sample.png");
  expect(png1.bytes.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  expect([png1.w, png1.h]).toEqual([logicalW, logicalH]);
  expect(png1.corner[3]).toBe(0);
  expect(png1.firstControl).toEqual([224, 108, 96, 255]);

  // 3x PNG
  await page.getByRole("button", { name: /^3×/ }).click();
  const png3 = await decodeDownload(
    Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PNG" }).click()]).then(([d]) => d)
  );
  expect([png3.w, png3.h]).toEqual([logicalW * 3, logicalH * 3]);

  // JPEG (transparent composited to white corner [255,255,255,255] + notice visible)
  await page.getByRole("button", { name: "JPEG", exact: true }).click();
  await expect(page.getByText(/JPEG does not support transparency/)).toBeVisible();
  const jpg3 = await decodeDownload(
    Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download JPEG" }).click()]).then(([d]) => d)
  );
  expect(jpg3.filename).toBe("afterframe-sample.jpeg");
  expect(jpg3.bytes.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
  expect([jpg3.w, jpg3.h]).toEqual([logicalW * 3, logicalH * 3]);
  expect(jpg3.corner[0]).toBeGreaterThan(250);
  expect(jpg3.corner[1]).toBeGreaterThan(250);
  expect(jpg3.corner[2]).toBeGreaterThan(250);

  // Clipboard success & permission-denied recovery
  await page.getByRole("button", { name: "Copy PNG" }).click();
  await expect(page.getByRole("button", { name: "Copy PNG" })).toHaveText("Copied");
  expect(await page.evaluate(() => (window as unknown as { __copiedMime?: string }).__copiedMime)).toMatch(/^image\/png:\d+$/);

  await page.evaluate(() => { (window as unknown as { __denyClipboard?: boolean }).__denyClipboard = true; });
  await page.getByRole("button", { name: "Copy PNG" }).click();
  await expect(page.getByText(/Clipboard permission was denied/)).toBeVisible();

  await page.getByRole("button", { name: "Close export dialog" }).click();

  // Long post & multi-image sample export
  await page.getByRole("button", { name: "More settings", exact: true }).click();
  await page.getByRole("button", { name: "Long post" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("tweet-render-canvas")).toBeVisible();
  await page.getByRole("button", { name: "Export" }).click();
  const longPng = await decodeDownload(
    Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PNG" }).click()]).then(([d]) => d)
  );
  expect(longPng.w).toBeGreaterThan(0);
  expect(longPng.h).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Close export dialog" }).click();

  await page.getByRole("button", { name: "More settings", exact: true }).click();
  await page.getByRole("button", { name: "With media" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("tweet-render-canvas")).toBeVisible();
  await page.getByRole("button", { name: "Export" }).click();
  const mediaPng = await decodeDownload(
    Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PNG" }).click()]).then(([d]) => d)
  );
  expect(mediaPng.w).toBeGreaterThan(0);
  expect(mediaPng.h).toBeGreaterThan(0);
});

test("changing the URL cancels retrieval and hidden failed photos allow export", async ({ page }) => {
  await page.goto("/imagestudio/tweetstudio");
  const input = page.getByRole("textbox", { name: "X post URL" });
  test.skip(process.env.NEXT_PUBLIC_ENABLE_EXPERIMENTAL_TWEET_RETRIEVAL === "false", "Retrieval disabled for this build");
  await expect(input).toBeVisible();
  await page.route("https://api.fxtwitter.com/**", async route => {
    const id = route.request().url().split("/").pop();
    if (id === "123") await new Promise(resolve => setTimeout(resolve, 500));
    await route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { status: {
        id, text: "Post " + id, author: { screen_name: "ada", name: "Ada" },
        media: { photos: [{ url: "https://pbs.twimg.com/media/missing.jpg" }] },
      } },
    });
  });
  await page.route("https://pbs.twimg.com/**", route => route.abort());
  await input.fill("https://x.com/ada/status/123");
  await input.press("Enter");
  await expect(page.getByText("Retrieving post from X…")).toBeVisible();
  await input.fill("https://x.com/ada/status/456");
  await input.press("Enter");
  await expect(page.getByRole("article", { name: "X post content" })).toContainText("Post 456");
  await page.getByRole("button", { name: "Continue without media" }).click();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const pixels = (canvas: HTMLCanvasElement) => canvas.toDataURL();
  const editor = await page.getByTestId("tweet-render-canvas").evaluate(pixels);
  expect(await page.getByTestId("tweet-export-preview").evaluate(pixels)).toBe(editor);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PNG" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.png$/);
});

test("rejects a wrong post, cancels photo loading and retries failed media safely", async ({ page }) => {
  test.skip(process.env.NEXT_PUBLIC_ENABLE_EXPERIMENTAL_TWEET_RETRIEVAL === "false", "Retrieval disabled for this build");
  await page.route("https://api.fxtwitter.com/**", route => {
    const id = route.request().url().split("/").pop()!;
    return route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { status: {
        id: id === "2" ? 3 : id, text: "Post " + id,
        author: { screen_name: "ada", name: "Ada" },
        media: Number(id) >= 3 ? { photos: [{ url: "https://pbs.twimg.com/media/" + id + ".png" }] } : undefined,
      } },
    });
  });
  await page.route("https://pbs.twimg.com/media/3.png", () => {});
  let requests = 0;
  await page.route("https://pbs.twimg.com/media/4.png", route => {
    if (++requests === 1) return route.abort();
    return route.fulfill({
      path: "public/images/horizon-preview.webp",
      contentType: "image/webp",
      headers: { "access-control-allow-origin": "*" },
    });
  });
  await page.goto("/imagestudio/tweetstudio");
  const input = page.getByRole("textbox", { name: "X post URL" });
  const exportButton = page.getByRole("button", { name: "Export", exact: true });
  const article = page.getByRole("article", { name: "X post content" });
  const load = async (id: string) => {
    await input.fill(`https://x.com/ada/status/${id}`);
    await input.press("Enter");
  };
  await load("1");
  await expect(article).toContainText("Post 1");
  await expect(exportButton).toBeEnabled();
  await load("2");
  await expect(page.locator("#retrieval-status")).toContainText("different post");
  await expect(article).toContainText("Post 1");
  await expect(exportButton).toBeDisabled();
  await input.fill("https://twitter.com/i/status/1?s=20");
  await expect(exportButton).toBeEnabled();
  const pending = page.waitForRequest("https://pbs.twimg.com/media/3.png");
  await load("3");
  const image = await pending;
  const cancelled = page.waitForEvent("requestfailed", { predicate: request => request === image });
  await load("4");
  await cancelled;
  await expect(article).toContainText("Post 4");
  await expect(page.getByText("Some post media could not be loaded.", { exact: false })).toBeVisible();
  await load("4");
  await expect(exportButton).toBeEnabled();
  expect(requests).toBe(2);
});
