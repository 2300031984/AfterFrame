import Link from "next/link";
import { BrandMark } from "../../../components/brand-mark";
import { Button } from "../../../components/ui";
import { brand } from "../../../lib/brand";
import { getStudioTheme, studioThemeRoot } from "../../../lib/theme";
import { ThemeToggle } from "../../studio/theme-toggle";
import studioStyles from "../../studio/workspace.module.css";
import styles from "./workspace.module.css";
const downloadPath = "M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4";

function initializeTheme(node: HTMLDivElement | null) {
  if (node) node.dataset.theme = getStudioTheme();
}

export function StudioShell({ title, canvasId, settings, children, canExport, preload, onExport }: {
  title: string;
  canvasId: string;
  settings: React.ReactNode;
  children: React.ReactNode;
  canExport: boolean;
  preload?: () => void;
  onExport: React.MouseEventHandler<HTMLButtonElement>;
}) {
  return (
    <div id={studioThemeRoot} className={`${studioStyles.workspace} ${studioStyles.studioPage} ${styles.root}`} ref={initializeTheme} suppressHydrationWarning>
      <a href={"#" + canvasId} className={studioStyles.skipLink}>Skip to preview</a>
      <header className={`${studioStyles.toolbar} ${styles.toolbar}`}>
        <nav className={studioStyles.studioIdentity} aria-label={title + " navigation"}>
          <Link href="/imagestudio" prefetch={false} className={studioStyles.wordmark} aria-label="Back to Tools" title="Back to Tools">
            <BrandMark />
          </Link>
          <h1>{title}</h1>
          <Link href="/" prefetch={false} className={studioStyles.studioByline} aria-label="Back to Afterframe">
            by {brand.wordmark}
          </Link>
        </nav>
        <div className={`${studioStyles.actions} ${styles.actions}`}>
          <ThemeToggle />
          {settings}
          <Button
            className={`${studioStyles.export} ${styles.export}`}
            disabled={!canExport}
            aria-haspopup="dialog"
            title={canExport ? "Export image" : "Preparing preview…"}
            onPointerEnter={preload}
            onFocus={preload}
            onClick={onExport}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={downloadPath} />
            </svg>
            Export
          </Button>
        </div>
      </header>
      {children}
    </div>
  );
}
