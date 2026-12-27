import type { TweetPost } from "./post-data";

export interface TweetAssets {
  avatar: HTMLImageElement | null;
  media: HTMLImageElement[];
  failed: boolean;
  avatarFailed?: boolean;
}

const ALLOWED_EXTERNAL_MEDIA_HOSTS = new Set([
  "pbs.twimg.com",
  "abs.twimg.com",
]);

const MAX_MEDIA_SIDE = 8192;
const MAX_MEDIA_PIXELS = 16_000_000;
const MEDIA_TIMEOUT_MS = 10_000;

export function isAllowedMediaUrl(src: string, origin: string): { allowed: boolean; external: boolean; href: string } {
  try {
    const url = new URL(src, origin);
    if (url.origin === origin) {
      return { allowed: true, external: false, href: url.href };
    }
    if (url.protocol === "https:" && ALLOWED_EXTERNAL_MEDIA_HOSTS.has(url.hostname.toLowerCase())) {
      return { allowed: true, external: true, href: url.href };
    }
    return { allowed: false, external: true, href: url.href };
  } catch {
    return { allowed: false, external: false, href: "" };
  }
}

async function loadTweetImage(src: string, signal: AbortSignal): Promise<HTMLImageElement> {
  const check = isAllowedMediaUrl(src, window.location.origin);
  if (!check.allowed) {
    throw new Error("Media host is not supported for local rendering.");
  }
  signal.throwIfAborted();

  const controller = new AbortController();
  const onAbort = () => controller.abort(signal.reason);
  signal.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(new DOMException("Image load timed out", "TimeoutError")), MEDIA_TIMEOUT_MS);

  const image = new Image();
  if (check.external) {
    image.crossOrigin = "anonymous";
  }
  const cancel = () => image.removeAttribute("src");
  controller.signal.addEventListener("abort", cancel, { once: true });

  try {
    image.src = check.href;
    await image.decode();
    controller.signal.throwIfAborted();
    if (
      !image.naturalWidth ||
      !image.naturalHeight ||
      image.naturalWidth > MAX_MEDIA_SIDE ||
      image.naturalHeight > MAX_MEDIA_SIDE ||
      image.naturalWidth * image.naturalHeight > MAX_MEDIA_PIXELS
    ) {
      throw new Error("Media dimensions exceed safe rendering limits.");
    }
    return image;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
    controller.signal.removeEventListener("abort", cancel);
  }
}

export function createLocalImageCache() {
  const controller = new AbortController();
  const images = new Map<string, HTMLImageElement>();
  return {
    async load(src: string, signal = controller.signal) {
      const active = AbortSignal.any([signal, controller.signal]);
      active.throwIfAborted();
      const cached = images.get(src);
      if (cached) return cached;
      const image = await loadTweetImage(src, active);
      active.throwIfAborted();
      if (images.size >= 8) images.delete(images.keys().next().value!);
      images.set(src, image);
      return image;
    },
    dispose() {
      controller.abort();
      images.clear();
    },
  };
}

export async function decodeTweetAssets(
  post: TweetPost,
  signal: AbortSignal,
  load: (src: string, signal: AbortSignal) => Promise<HTMLImageElement> = loadTweetImage,
): Promise<TweetAssets> {
  const avatar = post.author.avatarSrc ? load(post.author.avatarSrc, signal) : Promise.resolve(null);
  const [avatarResult, ...mediaResults] = await Promise.allSettled([
    avatar,
    ...(post.media ?? []).map(media => load(media.src, signal)),
  ]);
  signal.throwIfAborted();
  return {
    avatar: avatarResult.status === "fulfilled" ? avatarResult.value : null,
    media: mediaResults.flatMap(result => result.status === "fulfilled" && result.value ? [result.value] : []),
    avatarFailed: avatarResult.status === "rejected",
    failed: mediaResults.some(result => result.status === "rejected"),
  };
}
