"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { EditorView } from "@codemirror/view";
import { Companion, reactMascot } from "../../../components/mascot-companion";
import { StudioShell } from "../tweetstudio/studio-shell";
import { CustomizationDock, getPreviewBackgroundStyle, SettingsMenu, SettingsRange } from "../tweetstudio/customization-dock";
import { createDefaultComposition } from "../tweetstudio/editor-state";
import { getPreviewScale } from "../tweetstudio/card-layout";
import { ImageExportDialog } from "../tweetstudio/export-dialog";
import styles from "../tweetstudio/workspace.module.css";
import { exportDimensions } from "./dimensions";
import code from "./workspace.module.css";

const Editor = dynamic(() => import("./editor"), { ssr: false });
const languages = ["Auto", "JavaScript", "TypeScript", "JSX", "TSX", "Python", "C", "C++", "Java", "Go", "Rust", "HTML", "CSS", "JSON", "YAML", "SQL", "Bash", "Markdown", "Plain text"];
const themes = ["Gotham", "Afterdark", "Paper", "Matcha", "Dusk", "Espresso"];
const fonts = ["monospace", "ui-monospace", "Courier New"];
const windows = ["Mac", "Minimal", "Frameless"];
const defaults = {
  theme: "Gotham", language: "Auto", window: "Mac", numbers: true, filename: true,
  wrap: true, tabSize: 2, fontSize: 16, lineHeight: 1.6, font: "monospace",
  radius: 16, shadow: true, width: 800, weight: 400, ligatures: false,
};

export function CodeWorkspace() {
  const dock = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<EditorView | null>(null);
  const [name, setName] = useState("afterframe.ts");
  const [settings, setSettings] = useState(defaults);
  const [exporting, setExporting] = useState(false);
  const [composition, setComposition] = useState(createDefaultComposition);
  const [actual, setActual] = useState(false);
  const [size, setSize] = useState({ width: 0, height: 0, exportWidth: 0, exportHeight: 0, fit: 1 });
  const [checkStatus, setCheckStatus] = useState("");
  const [problems, setProblems] = useState(0);
  const [error, setError] = useState("");
  const [snapshot, setSnapshot] = useState<Awaited<ReturnType<typeof import("./export").prepareExport>> | null>(null);
  const { background, padding } = composition;
  const scale = actual ? 1 : size.fit;

  useEffect(() => {
    if (!view) return;
    const canvas = frame.current!;
    const area = stage.current!;
    const observer = new ResizeObserver(() => {
      const width = canvas.offsetWidth;
      const height = canvas.offsetHeight;
      const output = exportDimensions(canvas, view);
      const css = getComputedStyle(area);
      const fit = getPreviewScale({ width, height }, {
        width: area.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight),
        height: area.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom),
      });
      setSize({ width, height, exportWidth: output.width, exportHeight: output.height, fit: Math.max(0.5, fit) });
    });
    observer.observe(canvas, { box: "border-box" });
    observer.observe(view.contentDOM);
    observer.observe(area);
    return () => observer.disconnect();
  }, [view]);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("afterframe-code-preferences") ?? "{}");
      setSettings(previous => ({
        ...previous,
        theme: themes.includes(saved.theme) ? saved.theme : previous.theme,
        font: fonts.includes(saved.font) ? saved.font : previous.font,
        window: windows.includes(saved.window) ? saved.window : previous.window,
      }));
    } catch {
      // Storage can be unavailable in private browsing.
    }
  }, []);

  function select(key: "theme" | "language" | "window" | "font", label: string, options: string[]) {
    return <select aria-label={label} value={settings[key]} onChange={event => {
      const next = { ...settings, [key]: event.target.value };
      setSettings(next);
      try {
        localStorage.setItem("afterframe-code-preferences", JSON.stringify({
          theme: next.theme, font: next.font, window: next.window,
        }));
      } catch {
        // Keep the current session usable when storage is blocked.
      }
      if (key === "theme") reactMascot("curious");
    }}>
      {options.map(option => <option key={option} value={option} data-palette={key === "theme" ? option : undefined}>
        {option === "ui-monospace" ? "System mono" : option === "monospace" ? "Monospace" : option}
      </option>)}
    </select>;
  }

  function group(label: string, control: React.ReactNode) {
    return <div className={styles.dockGroup}>
      <span className={styles.groupLabel}>{label}</span>
      <div className={styles.segmented}>{control}</div>
    </div>;
  }

  function toggle(key: "numbers" | "filename" | "wrap" | "shadow" | "ligatures", label: string) {
    return <label>{label}<input type="checkbox" checked={settings[key]}
      onChange={event => setSettings({ ...settings, [key]: event.target.checked })} /></label>;
  }

  function range(key: "fontSize" | "lineHeight" | "tabSize" | "radius" | "width" | "weight", label: string, min: number, max: number, step = 1) {
    return <SettingsRange label={label} min={min} max={max} step={step} value={settings[key]}
      unit={key === "weight" || key === "lineHeight" || key === "tabSize" ? "" : "px"}
      onChange={value => setSettings({ ...settings, [key]: value })} />;
  }

  return <StudioShell title="Code Studio" canvasId="code-canvas" canExport={!!view && !!size.width && !exporting}
    onExport={async event => {
      event.currentTarget.focus();
      setError("");
      setExporting(true);
      try {
        const { prepareExport } = await import("./export");
        setSnapshot(await prepareExport(view!, frame.current!, settings, composition, name));
      } catch {
        setError("Could not prepare the image. Try a shorter snippet or a different background.");
        reactMascot("error");
      } finally {
        setExporting(false);
      }
    }}
    settings={<SettingsMenu>
      <div className={styles.more}>
        <span className={styles.moreLabel}>Typography</span>
        <label>Font{select("font", "Font", fonts)}</label>
        {range("fontSize", "Font size", 12, 28)}
        {range("weight", "Font weight", 400, 700, 100)}
        {toggle("ligatures", "Ligatures")}
        {range("lineHeight", "Line height", 1.2, 2, 0.1)}
        {range("tabSize", "Tab size", 2, 8)}
        {toggle("wrap", "Wrap lines")}
        <div className={styles.samples}>
          <span className={styles.moreLabel}>Code window</span>
        </div>
        <label>Window style{select("window", "Window style", windows)}</label>
        {toggle("numbers", "Line numbers")}
        {toggle("filename", "Filename")}
        {toggle("shadow", "Shadow")}
        {range("radius", "Corner radius", 0, 32)}
        {range("width", "Maximum width", 320, 1200, 20)}
      </div>
    </SettingsMenu>}>
    <main className={`${styles.main} ${code.main}`}>
      <div className={`${styles.previewArea} ${code.previewArea}`}>
        <div id="code-canvas" className={styles.stage} ref={stage} tabIndex={0} aria-label="Code preview">
          <div className={code.preview} style={{ width: size.width * scale, height: size.height * scale }}>
            <div ref={frame} className={code.frame} data-palette={settings.theme}
              style={{ ...getPreviewBackgroundStyle(background), padding, transform: `scale(${scale})` }}>
              <div className={code.window} style={{
                maxWidth: settings.width, borderRadius: settings.radius,
                boxShadow: settings.shadow ? "0 14px 36px #0003" : undefined,
                fontWeight: settings.weight, fontVariantLigatures: settings.ligatures ? "normal" : "none",
                fontFamily: settings.font, fontSize: settings.fontSize, lineHeight: settings.lineHeight,
              }}>
                {settings.window !== "Frameless" && (settings.filename || settings.window === "Mac") &&
                  <div className={code.title}>
                    {settings.window === "Mac" && <span aria-hidden="true" />}
                    {settings.filename && <input aria-label="Filename" value={name} maxLength={100}
                      onChange={event => setName(event.target.value)} />}
                  </div>}
                <Editor language={settings.language} filename={name} numbers={settings.numbers}
                  wrap={settings.wrap} tabSize={settings.tabSize} onReady={setView} onProblems={setProblems} onCheckStatus={setCheckStatus} />
              </div>
            </div>
          </div>
        </div>
        <div className={styles.dimensions}>
          {size.exportWidth} × {size.exportHeight} px
          {(size.fit < 1 || actual) && <button type="button" className={styles.zoom} aria-controls="code-canvas"
            aria-label={actual ? "Fit preview" : "View at 100%"} onClick={() => setActual(!actual)}>
            {actual ? "Fit" : "100%"}
          </button>}
          <span role="status">
            {checkStatus && <span> · {checkStatus}</span>}
            {problems > 0 && <button type="button" className={styles.zoom} onClick={async () => {
              const { openLintPanel } = await import("@codemirror/lint");
              if (view) openLintPanel(view);
            }}>
              {problems} syntax {problems === 1 ? "error" : "errors"}
            </button>}
          </span>
          {error && <p role="alert">{error}</p>}
        </div>
      </div>
      <div className={styles.controls}>
        <CustomizationDock dockRef={dock} settings={composition} onChange={setComposition}
          first={group("Theme", <div className={code.theme} data-palette={settings.theme}>
            <span aria-hidden="true" />{select("theme", "Theme", themes)}
          </div>)}
          last={group("Language", select("language", "Language", languages))} />
      </div>
    </main>
    <Companion dockRef={dock} />
    {snapshot && <ImageExportDialog {...snapshot} onClose={() => setSnapshot(null)} />}
  </StudioShell>;
}
