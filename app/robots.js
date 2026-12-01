export default function robots() {
  const siteUrl =
    process.env.NEXT_PUBLIC_SITE_URL || "https://peemente.netlify.app";

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/export", "/api/"],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
