"use client";

import { Companion, reactMascot } from "../../../components/mascot-companion";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BrandMark } from "../../../components/brand-mark";
import { Button } from "../../../components/ui";
import { brand } from "../../../lib/brand";
import { getStudioTheme, studioThemeRoot } from "../../../lib/theme";
import { ThemeToggle } from "../../studio/theme-toggle";
import studioStyles from "../../studio/workspace.module.css";
import { createTweetEditorState } from "./editor-state";
import { getPreviewScale, type Dimensions } from "./card-layout";
import { createLocalImageCache, decodeTweetAssets } from "./media";
import { postAttribution, postMetadata, type TweetPost } from "./post-data";
import { loadTweetFonts, renderTweetComposition } from "./renderer";
import styles from "./workspace.module.css";
import { CustomizationDock, SecondarySettingsMenu } from "./customization-dock";
import type { TweetExportSnapshot } from "./export-utils";
import { createFxEmbedProvider } from "./fxembed-provider";
import {
  createBoundedPostCache,
  isTweetRetrievalEnabled,
  retrieveTweetPost,
  TweetRetrievalError,
} from "./retrieval-provider";
import { LiquidButton } from "./liquid-button";
import { LOCAL_SAMPLES } from "./sample-posts";
import { parseTweetPostUrl } from "./url-parser";

const loadTweetExportDialog = () => import("./export-dialog").then((m) => m.TweetExportDialog);
let tweetExportPreload: Promise<unknown> | null = null;
function preloadTweetExport() {
  if (!tweetExportPreload) tweetExportPreload = loadTweetExportDialog().catch(() => { tweetExportPreload = null; });
}

const TweetExportDialog = dynamic(loadTweetExportDialog, { ssr: false });

const downloadPath = "M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4";

function initializeTheme(node: HTMLDivElement | null) {
  if (node) node.dataset.theme = getStudioTheme();
}

export function TweetWorkspace() {
  const [editor, setEditor] = useState(createTweetEditorState);
  const { post, composition, urlInput } = editor;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const previewAreaRef = useRef<HTMLDivElement>(null);
  const dimensionsRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState<Dimensions | null>(null);
  const [actualSize, setActualSize] = useState(false);
  const [available, setAvailable] = useState<Dimensions>({ width: 864, height: 480 });
  const [renderError, setRenderError] = useState("");
  const cacheRef = useRef<ReturnType<typeof createLocalImageCache> | null>(null);
  const [renderedBackground, setRenderedBackground] = useState("");
  const [renderScale, setRenderScale] = useState(1);
  const [deviceScale, setDeviceScale] = useState(1);
  const [exportSnapshot, setExportSnapshot] = useState<(TweetExportSnapshot & { preview: HTMLCanvasElement }) | null>(null);
  const resolvedArtworkRef = useRef<{ url: string; image: HTMLImageElement } | null>(null);

  const [rendered, setRendered] = useState<Pick<typeof editor, "post" | "composition"> | null>(null);
  const retrievalEnabled = isTweetRetrievalEnabled();
  const [retrievalState, setRetrievalState] = useState<
    "idle" | "validating" | "loading" | "decoding" | "ready" | "error"
  >("idle");
  const [retrievalError, setRetrievalError] = useState("");
  const [retrievalRetryable, setRetrievalRetryable] = useState(false);
  const retrievalAbortRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);
  const postCacheRef = useRef<ReturnType<typeof createBoundedPostCache> | null>(null);
  const providerRef = useRef<ReturnType<typeof createFxEmbedProvider> | null>(null);

  useEffect(() => {
    let resolution: MediaQueryList;
    const update = () => {
      const ratio = window.devicePixelRatio || 1;
      setDeviceScale(Math.max(1, ratio));
      if (resolution?.matches) return;
      resolution?.removeEventListener("change", update);
      resolution = window.matchMedia(`(resolution: ${ratio}dppx)`);
      resolution.addEventListener("change", update);
    };
    update();
    window.addEventListener("resize", update);
    return () => {
      resolution.removeEventListener("change", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  useEffect(() => {
    const cache = createLocalImageCache();
    cacheRef.current = cache;
    postCacheRef.current = createBoundedPostCache();
    providerRef.current = createFxEmbedProvider();
    const canvas = canvasRef.current;
    return () => {
      retrievalAbortRef.current?.abort();
      postCacheRef.current?.clear();
      cache.dispose();
      cacheRef.current = null;
      if (canvas) { canvas.width = 0; canvas.height = 0; }
    };
  }, []);

  function resetRetrieval() {
    retrievalAbortRef.current?.abort();
    setRetrievalState("idle");
    setRetrievalError("");
  }

  function selectPost(nextPost: TweetPost) {
    setActualSize(false);
    resetRetrieval();
    setEditor(previous => ({
      ...previous,
      post: nextPost,
      urlInput: "",
      composition: { ...previous.composition, showMedia: true },
    }));
  }

  async function handleRetrievePost(rawUrl = urlInput) {
    if (!retrievalEnabled) return;
    retrievalAbortRef.current?.abort();
    const controller = new AbortController();
    retrievalAbortRef.current = controller;
    const seq = ++requestSeqRef.current;

    setRetrievalState("validating");
    setRetrievalError("");
    setRetrievalRetryable(false);

    const parsed = parseTweetPostUrl(rawUrl);
    if (!parsed.ok) {
      setRetrievalState("error");
      setRetrievalError(parsed.reason);
      return;
    }

    try {
      setRetrievalState("loading");
      const provider = providerRef.current ?? createFxEmbedProvider();
      const { post: nextPost } = await retrieveTweetPost(rawUrl, {
        provider,
        signal: controller.signal,
        cache: postCacheRef.current ?? undefined,
        enabled: retrievalEnabled,
      });
      if (controller.signal.aborted || seq !== requestSeqRef.current) return;

      setRetrievalState("decoding");
      const cache = cacheRef.current!;
      const [assets] = await Promise.all([
        decodeTweetAssets(nextPost, controller.signal, cache.load),
        loadTweetFonts(),
      ]);
      if (controller.signal.aborted || seq !== requestSeqRef.current) return;

      preparedPostRef.current = nextPost;
      setPrepared({ post: nextPost, assets });
      reactMascot("excited", { message: "Yayyy! Post ready!" });
      setActualSize(false);
      setEditor(previous => ({ ...previous, post: nextPost, composition: { ...previous.composition, showMedia: true } }));
      setRetrievalState("ready");
    } catch (error) {
      if (controller.signal.aborted || seq !== requestSeqRef.current) return;
      if (error instanceof TweetRetrievalError) {
        setRetrievalState("error");
        setRetrievalError(error.message);
        setRetrievalRetryable(error.retryable);
      } else {
        setRetrievalState("error");
        setRetrievalError("Could not load this post. Try again.");
        setRetrievalRetryable(true);
      }
    }
  }

  const [prepared, setPrepared] = useState<{
    post: typeof post;
    assets: Awaited<ReturnType<typeof decodeTweetAssets>>;
  } | null>(null);
  const preparedPostRef = useRef<typeof post | null>(null);
  useEffect(() => {
    if (preparedPostRef.current === post) return;
    const controller = new AbortController();
    const cache = cacheRef.current!;
    void Promise.all([decodeTweetAssets(post, controller.signal, cache.load), loadTweetFonts()])
      .then(([assets]) => {
        if (!controller.signal.aborted) {
          preparedPostRef.current = post;
          setPrepared({ post, assets });
        }
      })
      .catch(() => { if (!controller.signal.aborted) setRenderError("The preview could not be rendered. Reload to try again."); });
    return () => controller.abort();
  }, [post]);

  useEffect(() => {
    const stage = stageRef.current;
    const area = previewAreaRef.current;
    const caption = dimensionsRef.current;
    if (!stage || !area || !caption) return;
    const observer = new ResizeObserver(() => {
      const padding = getComputedStyle(stage);
      const gap = Number.parseFloat(getComputedStyle(area).rowGap);
      setAvailable({
        width: Math.max(1, area.clientWidth - parseFloat(padding.paddingLeft) - parseFloat(padding.paddingRight)),
        height: Math.max(1, area.clientHeight - caption.offsetHeight - gap - parseFloat(padding.paddingTop) - parseFloat(padding.paddingBottom)),
      });
    });
    observer.observe(area);
    observer.observe(caption);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const cache = cacheRef.current;
    if (!canvas || !cache || prepared?.post !== post) return;
    let cancelled = false;
    let frame = 0;
    const prepare = async () => {
      try {
        const image = composition.background.type === "artwork"
          ? await cache.load(composition.background.imageUrl) : null;
        if (cancelled) return;
        resolvedArtworkRef.current = image ? { url: composition.background.imageUrl, image } : null;
        frame = requestAnimationFrame(() => {
          try {
            const result = renderTweetComposition(canvas, post, {
              ...composition, background: { ...composition.background, image },
            }, prepared.assets, { scale: deviceScale, maxSide: Math.min(3600, 1800 * deviceScale) });
            setRendered({ post, composition });
            setDimensions({ width: result.width, height: result.height });
            setRenderedBackground(composition.background.type);
            setRenderScale(result.rasterScale);
            setRenderError(
              prepared.assets.failed && composition.showMedia
                ? post.source.kind === "retrieved"
                  ? "Some post media could not be loaded."
                  : "Some sample media could not be loaded."
                : "",
            );
          } catch {
            setRenderError("The preview could not be rendered. Reload to try again.");
          }
        });
      } catch {
        if (!cancelled) setRenderError("The selected background could not be loaded.");
      }
    };
    void prepare();
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [post, composition, prepared, deviceScale]);

  const loading = retrievalState === "validating" || retrievalState === "loading" || retrievalState === "decoding";
  const previewReady = prepared?.post === post && rendered?.post === post && rendered.composition === composition;
  const enteredPost = parseTweetPostUrl(urlInput);
  const urlPending = post.source.kind === "retrieved" && (!enteredPost.ok || enteredPost.postId !== post.id);
  const canExport = previewReady && !loading && !urlPending && !(composition.showMedia && prepared?.assets.failed);
  const fittedScale = dimensions ? getPreviewScale(dimensions, available) : 0;
  const scale = actualSize ? 1 : fittedScale;
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !actualSize) return;
    stage.scrollLeft = (stage.scrollWidth - stage.clientWidth) / 2;
  }, [actualSize]);
  useEffect(() => {
    stageRef.current?.scrollTo(0, 0);
  }, [post, composition.ratio, composition.padding]);
  return (
    <div id={studioThemeRoot} className={`${studioStyles.workspace} ${studioStyles.studioPage} ${styles.root}`} ref={initializeTheme} suppressHydrationWarning>
      <a href="#tweet-canvas" className={studioStyles.skipLink}>Skip to preview</a>
      <header className={`${studioStyles.toolbar} ${styles.toolbar}`}>
        <nav className={studioStyles.studioIdentity} aria-label="Tweet Studio navigation">
          <Link href="/tools" prefetch={false} className={studioStyles.wordmark} aria-label="Back to Tools" title="Back to Tools">
            <BrandMark />
          </Link>
          <h1>Tweet Studio</h1>
          <Link href="/" prefetch={false} className={studioStyles.studioByline} aria-label="Back to Afterframe">
            by {brand.wordmark}
          </Link>
        </nav>
        <div className={`${studioStyles.actions} ${styles.actions}`}>
          <ThemeToggle />
          <SecondarySettingsMenu
            settings={composition}
            postId={post.id}
            onChange={(next) => {
              reactMascot("working", { thought: next.ratio !== composition.ratio ? "output" : "text" });
              if (next.ratio !== composition.ratio) setActualSize(false);
              setEditor((previous) => ({ ...previous, composition: next }));
            }}
            onSelectSample={(sampleId) => {
              const sample = LOCAL_SAMPLES.find((item) => item.post.id === sampleId);
              if (sample) {
                reactMascot("working", { thought: "quotes" });
                selectPost(sample.post);
              }
            }}
          />
          <Button
            className={`${studioStyles.export} ${styles.export}`}
            disabled={!dimensions || !canExport}
            aria-haspopup="dialog"
            title={dimensions ? "Export image" : "Preparing preview…"}
            onPointerEnter={preloadTweetExport}
            onFocus={preloadTweetExport}
            onClick={(event: React.MouseEvent<HTMLButtonElement>) => {
              if (!dimensions || !prepared || !canExport || !canvasRef.current) return;
              event.currentTarget.focus();
              const cachedArtwork =
                composition.background.type === "artwork" &&
                resolvedArtworkRef.current?.url === composition.background.imageUrl
                  ? resolvedArtworkRef.current.image
                  : null;
              reactMascot("happy");
              setExportSnapshot({
                preview: canvasRef.current,
                post,
                settings: {
                  ...composition,
                  background: { ...composition.background, image: cachedArtwork },
                },
                assets: prepared.assets,
                logicalDimensions: dimensions,
              });
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={downloadPath} />
            </svg>
            Export
          </Button>
        </div>
      </header>
      <main className={styles.main}>
        <div className={styles.inputArea}>
          {retrievalEnabled && <form
              noValidate
              className={styles.postActions}
              onSubmit={(event) => {
                event.preventDefault();
                void handleRetrievePost();
              }}
            >
              <div className={styles.urlGroup}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 13a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-2 2m3 5a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l2-2" /></svg>
                <input
                  type="url"
                  aria-label="X post URL"
                  aria-describedby="retrieval-status"
                  placeholder="Paste a link to an X post..."
                  value={urlInput}
                  onChange={(event) => {
                    const next = event.target.value;
                    setEditor(previous => ({ ...previous, urlInput: next }));
                    resetRetrieval();
                  }}
                />
              </div>
              <LiquidButton disabled={!urlInput.trim() || loading}>
                {retrievalState === "loading"
                  ? "Loading…"
                  : retrievalState === "decoding"
                    ? "Preparing…"
                    : "Load post"}
              </LiquidButton>
            </form>}
          {retrievalError ? (
            <p id="retrieval-status" role="alert" className={styles.error}>
              {retrievalError} Showing {postAttribution(post).toLowerCase()}.{" "}
              {retrievalRetryable && (
                <button
                  type="button"
                  className={styles.inlineAction}
                  onClick={() => void handleRetrievePost()}
                >
                  Retry
                </button>
              )}
            </p>
          ) : (
            <p id="retrieval-status" role="status" className={styles.status}>
              {retrievalState === "loading"
                ? "Retrieving post from X…"
                : retrievalState === "decoding"
                  ? "Decoding post media…"
                  : post.source.kind === "retrieved"
                    ? `Showing @${post.author.username} · ${urlPending ? "Load the new URL to export." : "X post"}`
                    : retrievalEnabled
                      ? "Public text or photo posts only."
                      : "Link loading is disabled. Choose a sample in More settings."}
            </p>
          )}
        </div>
        <div ref={previewAreaRef} className={styles.previewArea}>
          <div id="tweet-canvas" ref={stageRef} className={styles.stage} data-zoomed={actualSize} tabIndex={0} aria-label="Composition preview">
            <figure className={styles.preview} style={dimensions && scale ? { width: dimensions.width * scale } : undefined}>
              <canvas style={dimensions ? { aspectRatio: `${dimensions.width} / ${dimensions.height}` } : undefined} className={renderedBackground === "transparent" ? styles.checker : undefined} ref={canvasRef} data-testid="tweet-render-canvas" aria-hidden="true" hidden={!dimensions || rendered?.post !== post} />
              {!dimensions && !renderError && <p role="status" className={styles.status}>Preparing preview…</p>}
              {prepared?.post === post && prepared.assets.avatarFailed && (
                <p role="status" className={styles.status}>Avatar unavailable. Using a placeholder.</p>
              )}
              {renderError && (
                <p role="alert" className={styles.error}>
                  {renderError}{" "}
                  {prepared?.assets.failed && composition.showMedia && (
                    <button
                      type="button"
                      className={styles.inlineAction}
                      onClick={() =>
                        setEditor((previous) => ({
                          ...previous,
                          composition: { ...previous.composition, showMedia: false },
                        }))
                      }
                    >
                      Continue without media
                    </button>
                  )}
                </p>
              )}
              <article className="sr-only" aria-label={`${postAttribution(post)} content`}>
                <h2>{post.author.displayName}</h2>
                <p>@{post.author.username} · {postAttribution(post)}</p>
                <p>{post.text}</p>
                {composition.showMedia && post.media?.map((image, index) => <p key={index}>{image.alt}</p>)}
                {postMetadata(post, composition).length > 0 && <p>{postMetadata(post, composition).join(" · ")}</p>}
              </article>
            </figure>
          </div>
          <div ref={dimensionsRef} data-testid="tweet-composition-dimensions" className={styles.dimensions}>
            {dimensions && (
              <>
                {dimensions.width} × {dimensions.height} px
                {renderScale < 0.999 && " · scaled preview"}
                {(fittedScale < 1 || actualSize) && (
                  <button
                    type="button"
                    className={styles.zoom}
                    aria-controls="tweet-canvas"
                    aria-label={actualSize ? "Fit preview" : "View at 100%"}
                    onClick={() => setActualSize(!actualSize)}
                  >
                    {actualSize ? "Fit" : "100%"}
                  </button>
                )}
                {!composition.showMedia && !!post.media?.length && <p>Media hidden · partial representation of the post.</p>}
              </>
            )}
          </div>
        </div>
        <div className={styles.controls}>
          <CustomizationDock dockRef={dockRef} settings={composition} onChange={next => {
            reactMascot("working", { thought: next.background !== composition.background ? "background" : "tweet" });
            if (next.padding !== composition.padding) setActualSize(false);
            setEditor(previous => ({ ...previous, composition: next }));
          }} />
        </div>
      </main>
      <Companion dockRef={dockRef} />
      {exportSnapshot && (
        <TweetExportDialog
          snapshot={exportSnapshot}
          loadArtwork={(src) => cacheRef.current!.load(src)}
          onClose={() => setExportSnapshot(null)}
        />
      )}
    </div>
  );
}
