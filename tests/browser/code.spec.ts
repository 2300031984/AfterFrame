import { expect, test, type Locator } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function pasteCode(editor: Locator, text: string) {
  await editor.press("ControlOrMeta+a");
  await editor.evaluate((element, code) => {
    const data = new DataTransfer();
    data.setData("text/plain", code);
    const event = new ClipboardEvent("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: data });
    element.dispatchEvent(event);
  }, text);
}

test("inline editing, syntax and window controls", async ({ page }) => {
  await page.goto("/imagestudio/codestudio");
  const editor = page.getByRole("textbox", { name: "Code", exact: true });
  await expect(editor).toContainText("createSomethingBeautiful");
  await expect(page.getByLabel("Theme", { exact: true })).toHaveValue("Gotham");
  await expect(editor).toHaveCSS("caret-color", "rgb(255, 255, 255)");
  await expect(page.locator('#code-canvas [data-palette="Gotham"]')).toHaveCSS("background-image", "linear-gradient(145deg, rgb(220, 230, 220), rgb(185, 203, 189))");
  await expect(editor.locator(".keyword").first()).toBeVisible();
  await expect(page.locator(".cm-gutters")).toHaveCSS("border-right-width", "0px");
  await expect(page.getByRole("textbox", { name: "Filename" }).locator("..")).toHaveCSS("background-color", "rgb(251, 248, 243)");
  await page.getByRole("textbox", { name: "Filename", exact: true }).fill("hello.py");
  await page.getByLabel("Language").selectOption("Python");
  await editor.press("ControlOrMeta+a");
  await page.keyboard.insertText("def hello():\n  return '世界'");
  await expect(editor.locator(".string")).toHaveText("'世界'");
  await editor.press("Tab");
  await editor.press("ControlOrMeta+z");
  await page.getByLabel("Theme", { exact: true }).selectOption("Paper");
  await expect(editor).toHaveCSS("caret-color", "rgb(50, 47, 41)");
  await page.getByRole("button", { name: "More settings" }).click();
  await page.getByLabel("Line numbers").uncheck();
  await expect(page.locator(".cm-lineNumbers")).toHaveCount(0);
  await page.getByLabel("Window style").selectOption("Frameless");
  await expect(page.getByRole("textbox", { name: "Filename" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("transparent PNG and opaque JPEG downloads", async ({ page }) => {
  await page.goto("/imagestudio/codestudio");
  await page.getByRole("switch", { name: "Background" }).click();
  await page.getByRole("button", { name: "32", exact: true }).click();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Export image" });
  await expect(dialog).toBeVisible();
  for (const format of ["PNG", "JPEG"]) {
    await dialog.getByRole("button", { name: format, exact: true }).click();
    const pending = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Download " + format }).click();
    const bytes = await readFile(await (await pending).path());
    const pixels = await page.evaluate(async data => {
      const image = await createImageBitmap(new Blob([new Uint8Array(data)]));
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(image, 0, 0);
      image.close();
      const corner = Array.from(ctx.getImageData(0, 0, 1, 1).data);
      const lastLine = ctx.getImageData(100, canvas.height - 78, canvas.width - 200, 24).data;
      return {
        dimensions: `${canvas.width} × ${canvas.height} px`,
        corner,
        text: lastLine.some((value, i) => i % 4 === 0 && value > 160),
      };
    }, Array.from(bytes));
    await expect(dialog).toContainText(pixels.dimensions);
    expect(pixels.corner).toEqual(format === "PNG" ? [0, 0, 0, 0] : [255, 255, 255, 255]);
    expect(pixels.text).toBe(true);
  }
});

test("mobile dock and preview fit the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/imagestudio/codestudio");
  await expect(page.getByRole("textbox", { name: "Code", exact: true })).toBeVisible();
  const dock = page.getByRole("group", { name: "Composition customization" });
  expect((await dock.boundingBox())!.width).toBeLessThanOrEqual(390);
  await expect(page.getByLabel("Language")).toBeInViewport();
  await expect(page.getByRole("button", { name: "Export", exact: true })).toBeInViewport();
});

test("changing padding keeps the frame centered and updates its dimensions", async ({ page }) => {
  await page.setViewportSize({ width: 1536, height: 742 });
  await page.goto("/imagestudio/codestudio");
  const stage = page.locator("#code-canvas");
  const frame = stage.locator("[data-palette]");
  await expect(frame.locator(".keyword").first()).toBeVisible();
  const initial = await frame.evaluate(el => (el as HTMLElement).offsetWidth);
  for (const padding of [16, 128, 32, 64]) {
    await page.getByRole("button", { name: String(padding), exact: true }).click();
    await expect.poll(() => frame.evaluate(el => {
      const box = el.getBoundingClientRect();
      const area = el.closest("#code-canvas")!.getBoundingClientRect();
      return [
        (el as HTMLElement).offsetWidth,
        Math.round(Math.abs(box.x + box.width / 2 - area.x - area.width / 2)),
        Math.round(Math.abs(box.y + box.height / 2 - area.y - area.height / 2)),
        Math.round(Math.abs(el.parentElement!.clientWidth - box.width)),
      ];
    })).toEqual([initial + (padding - 64) * 2, 0, 0, 0]);
  }
});

test("pasting and copying preserve the draft without persisting its text", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "Playwright clipboard permission overrides require Chromium.");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/imagestudio/codestudio");
  const editor = page.getByRole("textbox", { name: "Code", exact: true });
  await editor.press("ControlOrMeta+a");
  await page.evaluate(() => navigator.clipboard.writeText("const secret = 42;\n\tconsole.log(secret);"));
  await editor.press("ControlOrMeta+v");
  await expect(editor).toContainText("console.log(secret)");
  await page.getByLabel("Theme", { exact: true }).selectOption("Dusk");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("button", { name: "Copy PNG" }).click();
  await expect(page.getByText("Copied", { exact: true }).first()).toBeAttached();
  expect(await page.evaluate(async () => (await navigator.clipboard.read())[0].types)).toContain("image/png");
  await page.reload();
  await expect(editor).toContainText("createSomethingBeautiful");
  await expect(page.getByLabel("Theme", { exact: true })).toHaveValue("Dusk");
});

test("zoom changes only the preview and empty snippets remain editable", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/imagestudio/codestudio");
  const editor = page.getByRole("textbox", { name: "Code", exact: true });
  await expect(editor).toContainText("createSomethingBeautiful");
  const dimensions = page.getByText(/\d+ × \d+ px/);
  await expect(dimensions).toContainText(/[1-9]\d* × [1-9]\d* px/);
  const before = await dimensions.innerText();
  await page.getByRole("button", { name: "View at 100%" }).click();
  await expect(dimensions).toContainText(before.split("px")[0]);
  await page.getByRole("button", { name: "Fit preview" }).click();
  await editor.press("ControlOrMeta+a");
  await editor.press("Backspace");
  await expect(editor).toHaveText("");
  await page.keyboard.insertText("λ");
  await expect(editor).toHaveText("λ");
});

test("long snippets remain editable and oversized exports fail safely", async ({ page }) => {
  await page.goto("/imagestudio/codestudio");
  const editor = page.getByRole("textbox", { name: "Code", exact: true });
  await pasteCode(editor, "const x = 1;\n".repeat(500));
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("shorter snippet");
  await editor.press("ControlOrMeta+a");
  await page.keyboard.insertText("const text = '" + "a".repeat(200) + "';");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Export image" })).toBeVisible();
});

test("settings sliders show their progress and update with the keyboard", async ({ page }) => {
  await page.goto("/imagestudio/codestudio");
  const trigger = page.getByRole("button", { name: "More settings" });
  await trigger.press("Enter");
  const panel = page.getByRole("dialog", { name: "More settings" });
  await expect(panel.getByLabel("Font", { exact: true })).toBeFocused();
  const sliders = panel.getByRole("slider");
  await expect(sliders).toHaveCount(6);
  for (const slider of await sliders.all()) {
    expect(await slider.evaluate(input => getComputedStyle(input).getPropertyValue("--fill"))).toMatch(/%$/);
  }
  const size = panel.getByRole("slider", { name: "Font size" });
  await size.press("End");
  await expect(size).toHaveCSS("--fill", "100%");
  await expect(panel.getByText("28 px")).toBeVisible();
  await size.press("Home");
  await expect(size).toHaveCSS("--fill", "0%");
  await size.press("Escape");
  await expect(trigger).toBeFocused();
});

test("syntax diagnostics follow the active grammar and disappear after correction", async ({ page }) => {
  await page.goto("/imagestudio/codestudio");
  const editor = page.getByRole("textbox", { name: "Code", exact: true });
  const language = page.getByLabel("Language");
  const errors = page.getByRole("button", { name: /syntax errors?/ });
  async function replace(text: string) {
    await editor.press("ControlOrMeta+a");
    await page.keyboard.insertText(text);
  }
  await language.selectOption("HTML");
  await replace("<div></span>");
  await expect(errors).toHaveText("1 syntax error");
  await errors.click();
  await expect(page.getByText(/Closing tag does not match/)).toBeVisible();
  await replace("<div></div>");
  await expect(errors).toHaveCount(0);
  await language.selectOption("JSON");
  await replace('{"value":}');
  await expect(errors).toBeVisible();
  await language.selectOption("Plain text");
  await expect(errors).toHaveCount(0);
  await expect(editor).toHaveText('{"value":}');
});

test("wide characters and long words wrap into visible export rows", async ({ page }) => {
  await page.goto("/imagestudio/codestudio");
  const editor = page.getByRole("textbox", { name: "Code", exact: true });
  await page.getByLabel("Language").selectOption("Plain text");
  for (const snippet of ["漢".repeat(60), "a".repeat(180)]) {
    await editor.press("ControlOrMeta+a");
    await page.keyboard.insertText(snippet);
    const rows = await editor.evaluate(el => Math.round(el.clientHeight / parseFloat(getComputedStyle(el).lineHeight)));
    expect(rows).toBeGreaterThan(1);
    await page.getByRole("button", { name: "Export", exact: true }).click();
    const canvas = page.locator("dialog canvas");
    await expect(canvas).toBeVisible();
    const visible = await canvas.evaluate((el, count) => {
      const image = el as HTMLCanvasElement;
      const ctx = image.getContext("2d")!;
      const pixels = ctx.getImageData(130, 120, image.width - 240, Math.ceil(count * 25.6)).data;
      const width = image.width - 240;
      return Array.from({ length: count }, (_, row) => {
        const start = Math.floor(row * 25.6) * width * 4;
        const end = Math.floor((row + 1) * 25.6) * width * 4;
        return pixels.slice(start, end).some((value, i) => i % 4 === 0 && value > 160);
      });
    }, rows);
    expect(visible).toEqual(Array(rows).fill(true));
    await page.keyboard.press("Escape");
  }
});

test("Auto avoids false errors for pasted Python and asks for confirmation on ambiguous code", async ({ page }) => {
  await page.goto("/imagestudio/codestudio");
  const editor = page.getByRole("textbox", { name: "Code", exact: true });
  await pasteCode(editor, 'print("hello")\nif True:\n    print("yes")');
  await expect(editor.locator(".keyword").first()).toHaveText("if");
  await pasteCode(editor, "const x = ;");
  await expect(page.getByText(/Auto · TypeScript · Select a language/)).toBeVisible();
  await expect(page.getByRole("button", { name: /syntax errors?/ })).toHaveCount(0);
  await page.getByLabel("Language").selectOption("TypeScript");
  await expect(page.getByRole("button", { name: /syntax errors?/ })).toBeVisible();
});

test("artwork uses the full image on the canvas and a thumbnail in the picker", async ({ page }) => {
  await page.goto("/imagestudio/codestudio");
  await page.getByRole("button", { name: "Choose background" }).click();
  const forest = page.getByRole("button", { name: "Golden Forest" });
  await expect(forest).toHaveCSS("background-image", /forest-preview.webp/);
  await forest.click();
  await expect(page.locator("#code-canvas [data-palette]")).toHaveCSS("background-image", /forest-4k.webp/);
});
