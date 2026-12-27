import type { EditorView } from "@codemirror/view";
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import { highlightCode } from "@lezer/highlight";
import { drawBackground, drawTitleBar } from "../../studio/canvas-primitives";
import type { TweetCompositionSettings } from "../tweetstudio/editor-state";
import { encodeCanvas, validateTweetExportBudget, type TweetExportFormat, type TweetExportScale } from "../tweetstudio/export-utils";
import { exportDimensions } from "./dimensions";
import { highlighter } from "./editor";
import styles from "./workspace.module.css";

export async function prepareExport(view: EditorView, frame: HTMLElement, settings: {
  numbers: boolean; wrap: boolean; tabSize: number; fontSize: number; font: string;
  lineHeight: number; radius: number; shadow: boolean; weight: number;
}, composition: TweetCompositionSettings, name: string) {
  const { state } = view;
  if (state.doc.length > 100_000) throw new Error("Snippet too long");
  const { padding } = composition;
  const window = frame.querySelector<HTMLElement>("." + styles.window)!;
  const title = window.querySelector<HTMLElement>("." + styles.title);
  const { width } = exportDimensions(frame, view);
  if (state.doc.lines * settings.lineHeight * settings.fontSize > 8192) throw new Error("Snippet too long");
  const barHeight = title?.offsetHeight ?? 0;
  const top = padding + 20 + barHeight;
  const gutter = view.dom.querySelector<HTMLElement>(".cm-gutters")?.offsetWidth ?? 0;
  const left = padding + 24 + gutter;
  const available = width - left - padding - 24;
  const css = getComputedStyle(frame);
  const colors = Object.fromEntries(["surface", "ink", "comment", "keyword", "string", "number", "property", "name"]
    .map(key => [key, css.getPropertyValue("--" + key).trim()]));
  const font = settings.weight + " " + settings.fontSize + "px " + settings.font;
  const lineHeight = settings.lineHeight * settings.fontSize;
  const preview = document.createElement("canvas");
  await document.fonts.ready;
  const layout = document.createElement("div");
  const content = getComputedStyle(view.contentDOM);
  Object.assign(layout.style, {
    position: "fixed", visibility: "hidden", top: "0", left: "0",
    width: available + "px", font, lineHeight: lineHeight + "px",
    whiteSpace: content.whiteSpace, overflowWrap: content.overflowWrap,
    wordBreak: content.wordBreak, tabSize: settings.tabSize,
    fontVariantLigatures: content.fontVariantLigatures,
  });
  const tokens: { text: Text; color: string }[] = [];
  const lines: HTMLElement[] = [];
  function nextLine() {
    const line = document.createElement("div");
    line.style.minHeight = lineHeight + "px";
    layout.append(line);
    lines.push(line);
  }
  nextLine();
  const tree = ensureSyntaxTree(state, state.doc.length, 500) ?? syntaxTree(state);
  highlightCode(state.doc.toString(), tree, highlighter, (value, classes) => {
    for (const part of value.split(/(\t)/)) {
      if (!part) continue;
      const text = document.createTextNode(part);
      lines.at(-1)!.append(text);
      if (part !== "\t") tokens.push({ text, color: colors[classes.split(" ")[0]] ?? colors.ink });
    }
  }, nextLine);

  const runs: { text: string; color: string; x: number; y: number }[] = [];
  const numbers: number[] = [];
  let height: number;
  document.body.append(layout);
  try {
    height = Math.ceil(top + layout.getBoundingClientRect().height + 20 + padding);
    if (!validateTweetExportBudget({ width, height }, "auto", 1).ok || layout.scrollWidth > available + 1) {
      throw new Error("Image too large");
    }
    for (const line of lines) numbers.push(line.offsetTop);
    const range = document.createRange();
    for (const { text, color } of tokens) {
      let start = 0;
      while (start < text.length) {
        range.setStart(text, start);
        range.setEnd(text, text.length);
        const rects = range.getClientRects();
        const first = rects[0];
        let end = text.length;
        if (rects.length > 1) {
          // Find the browser's first wrap point without measuring every character.
          let low = start + 1;
          let high = text.length;
          while (low < high) {
            const mid = Math.ceil((low + high) / 2);
            range.setEnd(text, mid);
            if (range.getClientRects().length === 1) low = mid;
            else high = mid - 1;
          }
          end = low;
        }
        runs.push({ text: text.data.slice(start, end), color, x: first.left, y: first.top + first.height / 2 });
        start = end;
      }
    }
  } finally {
    layout.remove();
  }
  const dimensions = { width, height };
  const background = { ...composition.background };
  if (background.type === "artwork") {
    const image = new Image();
    image.src = background.imageUrl;
    await image.decode();
    background.image = image;
  }
  const filename = title?.querySelector("input")?.value;
  const lights = !!title?.querySelector("span");
  function render(canvas: HTMLCanvasElement, scale: number, jpeg: boolean) {
    canvas.width = width * scale;
    canvas.height = height * scale;
    const context = canvas.getContext("2d")!;
    context.scale(scale, scale);
    drawBackground(context, background, width, height);
    if (jpeg && background.type === "transparent") {
      context.fillStyle = "#fff";
      context.fillRect(0, 0, width, height);
    }
    context.save();
    if (settings.shadow) {
      context.shadowColor = "#0003";
      context.shadowBlur = 36 * scale;
      context.shadowOffsetY = 14 * scale;
    }
    context.fillStyle = colors.surface;
    context.beginPath();
    context.roundRect(padding, padding, width - padding * 2, height - padding * 2, settings.radius);
    context.fill();
    if (barHeight) {
      context.clip();
      drawTitleBar(context, padding, padding, width - padding * 2, barHeight, { controls: lights });
    }
    context.restore();
    context.textBaseline = "middle";
    if (filename) {
      context.font = "500 13px Geist, sans-serif";
      context.textAlign = "center";
      context.fillStyle = "#22292b";
      context.fillText(filename, width / 2, padding + barHeight / 2, width - padding * 2 - 148);
    }
    context.font = font;
    if (settings.numbers) {
      context.textAlign = "right";
      context.fillStyle = colors.comment;
      numbers.forEach((y, index) => context.fillText(String(index + 1), left - 14, top + y + lineHeight / 2));
    }
    context.textAlign = "left";
    for (const run of runs) {
      context.fillStyle = run.color;
      context.fillText(run.text, left + run.x, top + run.y);
    }
  }
  render(preview, 1, false);
  return {
    preview, dimensions, ratio: "auto" as const, transparent: background.type === "transparent",
    defaultName: () => name || "afterframe",
    async encode(format: TweetExportFormat, scale: TweetExportScale, quality: number) {
      const canvas = document.createElement("canvas");
      try {
        render(canvas, scale, format === "jpeg");
        return await encodeCanvas(canvas, format, quality);
      } finally {
        canvas.width = canvas.height = 0;
      }
    },
  };
}
