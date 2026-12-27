import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/imagestudio/screenshotstudio"].map((path) => ({
    url: `https://afterframe.live${path}`,
  }));
}
