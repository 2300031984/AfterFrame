"use client";

import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { reactMascot } from "../../../components/mascot-companion";
import { CURATED_ARTWORK, GRADIENT_PRESETS, SOLID_SWATCHES } from "../../studio/background-presets";
import { ColorControl } from "../../studio/color-control";
import type { BackgroundConfig } from "../../studio/editor-state";
import {
  createDefaultComposition,
  TWEET_RATIOS,
  type TweetCompositionSettings,
  type TweetRatio,
} from "./editor-state";
import { LOCAL_SAMPLES } from "./sample-posts";
import styles from "./workspace.module.css";

const PADDING_OPTIONS = [16, 32, 64, 128] as const;

export function getPreviewBackgroundStyle(bg: BackgroundConfig, thumbnail = false): CSSProperties | undefined {
  if (bg.type === "solid") return { background: bg.value };
  if (bg.type === "gradient") {
    return { background: `linear-gradient(${bg.angle}deg, ${bg.value}, ${bg.secondaryValue})` };
  }
  if (bg.type === "artwork") {
    const preset = thumbnail && CURATED_ARTWORK.find((item) => item.src === bg.imageUrl);
    return {
      backgroundImage: `url(${preset ? preset.previewSrc : bg.imageUrl})`,
      backgroundSize: "cover",
      backgroundPosition: "center",
    };
  }
  return undefined;
}

type DockSettings = Pick<TweetCompositionSettings, "background" | "padding">;

export function CustomizationDock<T extends DockSettings & { appearance?: "light" | "dark" }>({
  first,
  last,
  dockRef,
  settings,
  onChange,
}: {
  dockRef: RefObject<HTMLDivElement | null>;
  first?: React.ReactNode;
  last?: React.ReactNode;
  settings: T;
  onChange: (settings: T) => void;
}) {
  const [bgOpen, setBgOpen] = useState(false);
  const [pointerBackground, setPointerBackground] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const lastOpaqueBgRef = useRef<BackgroundConfig | null>(
    settings.background.type !== "transparent" ? settings.background : null,
  );

  const bg = settings.background;
  useEffect(() => {
    if (bg.type !== "transparent") {
      lastOpaqueBgRef.current = bg;
    }
  }, [bg]);

  useEffect(() => {
    if (!bgOpen) return;
    if (!pointerBackground) {
      popoverRef.current?.querySelector<HTMLElement>('button[aria-pressed="true"], button')?.focus();
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!dockRef.current?.contains(event.target as Node)) setBgOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        setBgOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [bgOpen, dockRef, pointerBackground]);

  const update = (patch: Partial<TweetCompositionSettings>) =>
    onChange({ ...settings, ...patch });

  const setBackground = (patch: Partial<BackgroundConfig>) =>
    update({ background: { ...bg, image: null, imageUrl: "", ...patch } });

  const toggleBackground = () => {
    if (bg.type === "transparent") {
      const restored =
        lastOpaqueBgRef.current ?? createDefaultComposition().background;
      update({ background: { ...restored, image: null } });
    } else {
      lastOpaqueBgRef.current = bg;
      setBackground({ type: "transparent" });
    }
  };

  const bgEnabled = bg.type !== "transparent";

  return (
    <div ref={dockRef} className={styles.dock} role="group" aria-label="Composition customization">
      <div className={styles.dockBar}>
        {first ?? (
          <div className={styles.dockGroup}>
            <span className={styles.groupLabel} id="tweet-card-label">
              CARD
            </span>
            <div
              className={`${styles.segmented} ${styles.cardSegmented}`}
              role="group"
              aria-labelledby="tweet-card-label"
            >
              {(["light", "dark"] as const).map((appearance) => (
                <button
                  type="button"
                  key={appearance}
                  aria-pressed={settings.appearance === appearance}
                  onClick={() => update({ appearance })}
                >
                  {appearance === "light" ? "Light" : "Dark"}
                </button>
              ))}
            </div>
          </div>
        )}
        <span className={styles.dockSeparator} aria-hidden="true" />

        <div className={styles.dockGroup}>
          <span className={styles.groupLabel} id="tweet-bg-label">
            BACKGROUND
          </span>
          <div className={styles.bgControls} aria-labelledby="tweet-bg-label">
            <button
              type="button"
              role="switch"
              aria-checked={bgEnabled}
              aria-label="Background"
              className={styles.switch}
              onClick={toggleBackground}
            >
              <span className={styles.switchThumb} aria-hidden="true" />
            </button>
            <button
              ref={triggerRef}
              type="button"
              aria-label="Choose background"
              aria-expanded={bgOpen}
              aria-haspopup="dialog"
              aria-controls={bgOpen ? "tweet-background-popover" : undefined}
              className={`${styles.bgThumb} ${!bgEnabled ? styles.checker : ""}`}
              style={bgEnabled ? getPreviewBackgroundStyle(bg, true) : undefined}
              onClick={event => {
                setPointerBackground(event.detail > 0);
                if (!bgOpen) reactMascot("curious");
                setBgOpen((prev) => !prev);
              }}
            />
          </div>
        </div>

        <span className={styles.dockSeparator} aria-hidden="true" />

        <div className={styles.dockGroup}>
          <span className={styles.groupLabel} id="tweet-padding-label">
            PADDING
          </span>
          <div
            className={`${styles.segmented} ${styles.paddingSegmented}`}
            role="group"
            aria-labelledby="tweet-padding-label"
          >
            {PADDING_OPTIONS.map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={settings.padding === value}
                onClick={() => update({ padding: value })}
              >
                {value}
              </button>
            ))}
          </div>
        </div>
        {last && <>
          <span className={styles.dockSeparator} aria-hidden="true" />
          {last}
        </>}
      </div>

      {bgOpen && (
        <div
          ref={popoverRef}
          id="tweet-background-popover"
          role="dialog"
          aria-label="Background picker"
          className={styles.bgPopover}
          data-pointer={pointerBackground}
        >
          <div className={styles.swatchGrid}>
            {GRADIENT_PRESETS.map((gradient) => (
              <button
                type="button"
                key={gradient.name}
                title={gradient.name}
                aria-label={`${gradient.name} gradient`}
                aria-pressed={
                  bg.type === "gradient" &&
                  bg.value === gradient.a &&
                  bg.secondaryValue === gradient.b &&
                  bg.angle === gradient.angle
                }
                className={styles.swatch}
                style={{
                  background: `linear-gradient(${gradient.angle}deg, ${gradient.a}, ${gradient.b})`,
                }}
                onClick={() =>
                  setBackground({
                    type: "gradient",
                    value: gradient.a,
                    secondaryValue: gradient.b,
                    angle: gradient.angle,
                  })
                }
              />
            ))}
            {SOLID_SWATCHES.map((swatch) => (
              <button
                type="button"
                key={swatch.name}
                title={swatch.name}
                aria-label={`${swatch.name} solid`}
                aria-pressed={bg.type === "solid" && bg.value === swatch.hex}
                className={styles.swatch}
                style={{ background: swatch.hex }}
                onClick={() => setBackground({ type: "solid", value: swatch.hex })}
              />
            ))}
            {CURATED_ARTWORK.map((art) => (
              <button
                type="button"
                key={art.id}
                title={art.name}
                aria-label={art.name}
                aria-pressed={bg.type === "artwork" && bg.imageUrl === art.src}
                className={styles.swatch}
                style={{
                  backgroundImage: `url(${art.previewSrc})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }}
                onClick={() => setBackground({ type: "artwork", imageUrl: art.src })}
              />
            ))}
          </div>
          <div className={styles.bgPopoverFooter}>
            <span>Custom color</span>
            <ColorControl
              ariaLabel="Custom background color"
              value={bg.value}
              placement="right"
              onChange={(value) => setBackground({ type: "solid", value })}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export function SecondarySettingsMenu({
  settings,
  postId,
  onChange,
  onSelectSample,
}: {
  settings: TweetCompositionSettings;
  postId: string;
  onChange: (settings: TweetCompositionSettings) => void;
  onSelectSample: (sampleId: string) => void;
}) {
  const update = (patch: Partial<TweetCompositionSettings>) =>
    onChange({ ...settings, ...patch });

  return (
    <SettingsMenu>
          <div className={styles.moreSection}>
            <span className={styles.moreLabel}>Aspect ratio</span>
            <div className={styles.choices} role="group" aria-label="Composition ratios">
              {(["auto", ...Object.keys(TWEET_RATIOS)] as TweetRatio[]).map((ratio) => (
                <button
                  type="button"
                  key={ratio}
                  aria-pressed={settings.ratio === ratio}
                  onClick={() => update({ ratio })}
                >
                  {ratio === "auto" ? "Auto" : ratio}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.more}>
            <SettingsRange label="Corner radius" value={settings.cornerRadius} min={0} max={32}
              onChange={cornerRadius => update({ cornerRadius })} />
            <label>
              Card shadow
              <input
                type="checkbox"
                checked={settings.shadow.enabled}
                onChange={(event) =>
                  update({ shadow: { ...settings.shadow, enabled: event.target.checked } })
                }
              />
            </label>
            <label>
              Engagement metrics
              <input
                type="checkbox"
                checked={settings.showMetrics}
                onChange={(event) => update({ showMetrics: event.target.checked })}
              />
            </label>
            <label>
              Timestamp
              <input
                type="checkbox"
                checked={settings.showTimestamp}
                onChange={(event) => update({ showTimestamp: event.target.checked })}
              />
            </label>
            <label>
              Attached media
              <input
                type="checkbox"
                checked={settings.showMedia}
                onChange={(event) => update({ showMedia: event.target.checked })}
              />
            </label>
            <div className={styles.samples}>
              <span className={styles.moreLabel}>Sample posts</span>
              <div className={styles.choices} role="group" aria-label="Sample posts">
                {LOCAL_SAMPLES.map(({ post, label }) => (
                  <button
                    key={post.id}
                    type="button"
                    aria-pressed={postId === post.id}
                    onClick={() => onSelectSample(post.id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              className={styles.option}
              onClick={() => {
                onChange(createDefaultComposition());
                reactMascot("idle");
              }}
            >
              Reset appearance
            </button>
          </div>
    </SettingsMenu>
  );
}

export function SettingsRange({ label, value, min, max, step = 1, unit = "px", onChange }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (value: number) => void;
}) {
  const fill = (value - min) / (max - min) * 100;
  return (
    <label>
      {label} <output>{value}{unit && " " + unit}</output>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value}
        style={{ "--fill": fill + "%" } as CSSProperties}
        onChange={event => onChange(event.target.valueAsNumber)} />
    </label>
  );
}

export function SettingsMenu({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [pointerOpen, setPointerOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    if (!pointerOpen) panelRef.current?.querySelector<HTMLElement>('[aria-pressed="true"], select')?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, pointerOpen]);

  return (
    <div className={styles.settingsMenu} ref={rootRef} onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <button
        ref={triggerRef}
        type="button"
        className={styles.settingsTrigger}
        aria-label="More settings"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? "tweet-more-settings" : undefined}
        title="More settings"
        onClick={event => {
          setPointerOpen(event.detail > 0);
          if (!open) reactMascot("curious");
          setOpen((prev) => !prev);
        }}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 7h16 M4 12h16 M4 17h16 M8 5v4 M15 10v4 M10 15v4" />
        </svg>
      </button>

      <div
        ref={panelRef}
        hidden={!open}
        inert={!open}
        id="tweet-more-settings"
        role="dialog"
        aria-label="More settings"
        className={styles.settingsPopover}
        data-pointer={pointerOpen}
      >
        {children}
      </div>
    </div>
  );
}
