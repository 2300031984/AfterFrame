"use client";

import { MascotDecoration, reactMascot } from "../../../components/mascot-companion";

import { useLayoutEffect, useRef, useState } from "react";
import { useExportFeedback } from "../../studio/export-actions";
import studioStyles from "../../studio/workspace.module.css";
import {
  buildTweetDefaultFilename,
  copyPng,
  DEFAULT_JPEG_QUALITY,
  encodeTweetExportBlob,
  MAX_TWEET_EXPORT_SIDE,
  normalizeExportFilename,
  triggerBlobDownload,
  TWEET_EXPORT_FORMATS,
  TWEET_EXPORT_SCALES,
  validateTweetExportBudget,
  type TweetExportFormat,
  type TweetExportScale,
  type TweetExportSnapshot,
} from "./export-utils";

interface TweetExportDialogProps {
  snapshot: TweetExportSnapshot & { preview: HTMLCanvasElement };
  loadArtwork?: (src: string) => Promise<HTMLImageElement>;
  onClose: () => void;
}

export function TweetExportDialog({ snapshot, loadArtwork, onClose }: TweetExportDialogProps) {
  return <ImageExportDialog
    preview={snapshot.preview}
    dimensions={snapshot.logicalDimensions}
    ratio={snapshot.settings.ratio}
    transparent={snapshot.settings.background.type === "transparent"}
    defaultName={format => buildTweetDefaultFilename(snapshot.post, format)}
    encode={(format, scale, quality) => encodeTweetExportBlob(snapshot, format, scale, quality, loadArtwork)}
    onClose={onClose}
  />;
}

export function ImageExportDialog({ preview, dimensions, ratio, transparent, defaultName, encode, onClose }: {
  preview: HTMLCanvasElement;
  dimensions: TweetExportSnapshot["logicalDimensions"];
  ratio: TweetExportSnapshot["settings"]["ratio"];
  transparent: boolean;
  defaultName: (format: TweetExportFormat) => string;
  encode: (format: TweetExportFormat, scale: TweetExportScale, quality: number) => Promise<Blob>;
  onClose: () => void;
}) {
  const [format, setFormat] = useState<TweetExportFormat>("png");
  const [scale, setScale] = useState<TweetExportScale>(1);
  const [quality, setQuality] = useState(DEFAULT_JPEG_QUALITY);
  const [customFilename, setCustomFilename] = useState<string | null>(null);
  const [busy, setBusy] = useState<"download" | "clipboard" | null>(null);
  const [status, setStatus] = useExportFeedback();
  const [error, setError] = useState("");

  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  const budget = validateTweetExportBudget(dimensions, ratio, scale);
  const filename = customFilename ?? defaultName(format);

  useLayoutEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const source = preview;
    const scale = Math.min(1, 960 / Math.max(source.width, source.height));
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    if (format === "jpeg") {
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return () => {
      canvas.width = 0;
      canvas.height = 0;
    };
  }, [preview, format]);

  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    const trigger = document.activeElement;
    dialog.showModal();
    closeRef.current?.focus();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement) trigger.focus();
    };
  }, []);

  async function runExport(action: "download" | "clipboard") {
    if (busy || !budget.ok) return;
    reactMascot("working", { exporting: true });
    setBusy(action);
    setStatus("");
    setError("");
    try {
      if (action === "download") {
        const targetName = normalizeExportFilename(filename, format);
        const blob = await encode(format, scale, quality);
        triggerBlobDownload(blob, targetName);
        reactMascot("excited", { message: "Yayyy!" });
        setStatus("Download started");
      } else {
        await copyPng(() => encode("png", scale, 1));
        reactMascot("happy", { message: "Yayyy!" });
        setStatus("Copied");
      }
    } catch (err) {
      reactMascot("error", { message: "Oops! Try again?" });
      setError(err instanceof Error ? err.message : "Export failed. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className={`${studioStyles.dialogCard} ${studioStyles.exportDialog}`}
      aria-labelledby="tweet-export-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const controls = event.currentTarget.querySelectorAll<HTMLElement>("button:enabled, input:enabled");
        const first = controls[0];
        const last = controls[controls.length - 1];
        const active = document.activeElement;
        if (active === first && event.shiftKey) {
          event.preventDefault();
          last?.focus();
        } else if (active === last && !event.shiftKey) {
          event.preventDefault();
          first?.focus();
        }
      }}
    >
      <div className={studioStyles.exportDialogContent}>
        <div className={studioStyles.exportHeader}>
          <h3 id="tweet-export-dialog-title">Export image</h3>
          <MascotDecoration />
          <button
            type="button"
            ref={closeRef}
            className={studioStyles.dialogCloseButton}
            aria-label="Close export dialog"
            onClick={onClose}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className={studioStyles.exportPreviewPane}>
          <div
            className={studioStyles.exportPreviewStage}
            data-transparent={transparent && format !== "jpeg"}
          >
            <canvas ref={previewCanvasRef} className={studioStyles.exportPreviewCanvas} data-testid="tweet-export-preview" aria-hidden="true" />
          </div>
        </div>

        <div className={studioStyles.exportSettings}>
          <div className={studioStyles.controlGroup}>
            <span className={studioStyles.controlLabel}>Format</span>
            <div className={studioStyles.segmented} role="group" aria-label="Export format">
              {TWEET_EXPORT_FORMATS.map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  aria-pressed={format === fmt}
                  onClick={() => {
                    setFormat(fmt);
                    setError("");
                    setStatus("");
                  }}
                >
                  {fmt.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <div className={studioStyles.controlGroup}>
            <span className={studioStyles.rangeHeader}>
              <span className={studioStyles.controlLabel}>Resolution</span>
              <span className={studioStyles.rangeValue}>{budget.width} × {budget.height} px</span>
            </span>
            <div className={studioStyles.segmentedThree} role="group" aria-label="Resolution scale">
              {TWEET_EXPORT_SCALES.map((s) => {
                const candidate = validateTweetExportBudget(dimensions, ratio, s);
                return (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={scale === s}
                    onClick={() => {
                      setScale(s);
                      setError("");
                      setStatus("");
                    }}
                  >
                    {s}× ({candidate.width} × {candidate.height})
                  </button>
                );
              })}
            </div>
            <p className={studioStyles.hintText}>
              Exports are limited to {MAX_TWEET_EXPORT_SIDE.toLocaleString("en")} px per side and 24 MP total.
            </p>
            {!budget.ok && (
              <p className={studioStyles.error} role="alert">{budget.reason}</p>
            )}
          </div>

          {format === "jpeg" && (
            <label className={studioStyles.fieldRow}>
              <span className={studioStyles.rangeHeader}>
                <span className={studioStyles.controlLabel}>Quality</span>
                <span className={studioStyles.rangeValue}>{Math.round(quality * 100)}%</span>
              </span>
              <input
                type="range"
                aria-label="Export quality"
                min={50}
                max={100}
                value={Math.round(quality * 100)}
                onChange={(e) => setQuality(Number(e.target.value) / 100)}
              />
            </label>
          )}

          {transparent && format === "jpeg" && (
            <p className={studioStyles.hintText}>
              JPEG does not support transparency; transparent areas export filled with white.
            </p>
          )}

          <label className={studioStyles.fieldRow}>
            <span className={studioStyles.controlLabel}>Filename</span>
            <input
              type="text"
              aria-label="Export filename"
              className={studioStyles.textInput}
              value={filename}
              onFocus={(e) =>
                e.currentTarget.scrollIntoView({
                  block: "nearest",
                  behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
                })
              }
              onChange={(e) => setCustomFilename(e.target.value)}
            />
          </label>
        </div>

        <div className={studioStyles.exportActions}>
          <div className={studioStyles.cropActions}>
            <button
              type="button"
              className={studioStyles.primaryAction}
              disabled={!budget.ok}
              aria-disabled={busy !== null || !budget.ok}
              aria-label={`Download ${format.toUpperCase()}`}
            onClick={() => void runExport("download")}
            >
              {busy === "download" ? "Preparing…" : status === "Download started" ? "Started" : `Download ${format.toUpperCase()}`}
            </button>
            <button
              type="button"
              className={studioStyles.secondaryAction}
              disabled={!budget.ok}
              aria-disabled={busy !== null || !budget.ok}
              aria-label="Copy PNG"
            onClick={() => void runExport("clipboard")}
            >
              {busy === "clipboard" ? "Copying…" : status === "Copied" ? "Copied" : "Copy PNG"}
            </button>
          </div>
          <p className="sr-only" role="status">{status}</p>
          {error && <p className={studioStyles.error} role="alert">{error}</p>}
        </div>
      </div>
    </dialog>
  );
}
