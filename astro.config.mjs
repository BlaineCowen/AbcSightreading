import { defineConfig } from "astro/config";
import tailwind from "@astrojs/tailwind";
import svelte from "@astrojs/svelte";
import vercel from "@astrojs/vercel/serverless";

export default defineConfig({
  // The one address search engines should know the site by: canonical links,
  // Open Graph URLs and the sitemap are built on it. abc.blainecowen.com
  // serves the same pages, and canonical links point it here.
  site: "https://www.abc-sightreading.com",
  output: "server",
  // Old addresses that moved. Permanent, so search results follow; the
  // Vercel adapter writes these into its routes, and the dev server honours
  // them too.
  redirects: {
    "/sight-reading-factory-alternative": { status: 301, destination: "/why-abc-sight-reading" },
  },
  adapter: vercel({
    maxDuration: 60,
    // No runtime specified - let Vercel decide
  }),
  // applyBaseStyles off: globals.css (imported by Layout, so on every page)
  // already has @tailwind base/components/utilities, and the integration's own
  // copy sent a second full Tailwind build to every page (about 9.5 KB gz).
  integrations: [svelte(), tailwind({ applyBaseStyles: false })],
  vite: {
    // A second dev server (a check on a local database) gets its own cache with
    // VITE_CACHE_DIR: sharing node_modules/.vite, its re-optimising left the
    // first serving "504 Outdated Optimize Dep" and blank pages (2 November 2026).
    ...(process.env.VITE_CACHE_DIR ? { cacheDir: process.env.VITE_CACHE_DIR } : {}),
    ssr: {
      // zod is bundled so each importer gets its own copy: better-auth is
      // bundled and needs zod 4, but an external `zod` resolves at runtime to
      // the top-level zod 3 that Astro 4 brings ("z.looseObject is not a
      // function" on every auth route).
      noExternal: ["abcjs", "zod"],
    },
    server: {
      // The server answers this machine only (no --host in package.json): Vite 5
      // runs code sent by anyone who can reach it (GHSA-p4f5-76q4-ffq7, fixed in
      // 6.4.6). Phones and other machines come through `tailscale serve`, which
      // forwards to it, so its names are the only others allowed.
      allowedHosts: [".ts.net"],
    },
  },
});
