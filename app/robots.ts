import type { MetadataRoute } from "next";

const siteUrl = "https://www.bavarmandan.com";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/bavarmandan-control-110", "/api/", "/private-catalog"],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
