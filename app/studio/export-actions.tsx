"use client";

import { reactMascot } from "../../components/mascot-companion";

import { useEffect, useState } from "react";
import type { EditorDocumentState } from "./editor-state";
import {
  buildDefaultFilename,
  copyCompositionToClipboard,
  encodeCompositionBlob,
  normalizeExportFilename,
  triggerBlobDownload,
  type ExportFormat,
} from "./export-utils";
import styles from "./workspace.module.css";

export function useExportFeedback() {
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (!status) return;
    const timeout = window.setTimeout(() => setStatus(""), 1800);
    return () => window.clearTimeout(timeout);
  }, [status]);
  return [status, setStatus] as const;
}

export function ExportActions({
  doc,
  format = "png",
  scale = 1,
  quality = 1,
  filename = buildDefaultFilename(doc, format, scale),
  showDownload = true,
}: {
  doc: EditorDocumentState;
  format?: ExportFormat;
  scale?: 1 | 2;
  quality?: number;
  filename?: string;
  showDownload?: boolean;
}) {
  const [busy, setBusy] = useState<"download" | "clipboard" | null>(null);
  const [status, setStatus] = useExportFeedback();
  const [error, setError] = useState("");

  async function runExport(action: "download" | "clipboard") {
    if (busy) return;
    reactMascot("working", { exporting: true });
    setBusy(action);
    setStatus("");
    setError("");
    try {
      if (action === "download") {
        const targetName = normalizeExportFilename(filename, format);
        const blob = await encodeCompositionBlob(doc, format, scale, quality);
        triggerBlobDownload(blob, targetName);
        reactMascot("excited", { message: "Yayyy!" });
        setStatus("Download started");
      } else {
        await copyCompositionToClipboard(doc, scale);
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
    <div className={styles.exportActions}>
      <div className={styles.cropActions}>
        {showDownload && (
          <button
            type="button"
            className={styles.primaryAction}
            aria-disabled={busy !== null}
            aria-label={`Download ${format.toUpperCase()}`}
            onClick={() => void runExport("download")}
          >
            {busy === "download" ? "Preparing…" : status === "Download started" ? "Started" : `Download ${format.toUpperCase()}`}
          </button>
        )}
        <button
          type="button"
          className={styles.secondaryAction}
          aria-disabled={busy !== null}
          aria-label="Copy PNG"
          onClick={() => void runExport("clipboard")}
        >
          {busy === "clipboard" ? "Copying…" : status === "Copied" ? "Copied" : "Copy PNG"}
        </button>
      </div>
      <p className="sr-only" role="status">{status}</p>
      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
  );
}
