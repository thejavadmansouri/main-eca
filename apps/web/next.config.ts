import type { NextConfig } from "next";
import { networkInterfaces } from "node:os";
import path from "node:path";

const devDesignerOrigin = process.env.TEST_BLUM_URL?.trim().replace(/\/+$/, "");
const apiPort = process.env.NEXT_PUBLIC_API_PORT?.trim() || "3000";
const workspaceRoot = path.resolve(typeof __dirname !== "undefined" ? __dirname : process.cwd(), "../..");

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR?.trim() || ".next",
  output: "standalone",
  turbopack: {
    root: workspaceRoot,
  },
  experimental: {
    turbopackFileSystemCacheForDev: false,
  },

  // On-prem LAN panel: server-side image optimization buys nothing here and
  // pulls in `sharp`, a per-OS native binary. Turning it off lets the web bundle
  // be built anywhere (e.g. a Mac) and dropped onto the Windows server for a
  // quick front-end-only update, without shipping a wrong-platform sharp.
  images: { unoptimized: true },

  allowedDevOrigins: [
    ...Object.values(networkInterfaces()).flatMap(entries => (entries ?? [])
      .filter(entry => entry.family === "IPv4" && !entry.internal)
      .map(entry => entry.address)),
    "10.141.233.130",
    "192.168.1.136",
    "192.168.1.179",
    "192.168.*.*",
    "10.*.*.*",
    // پیش‌نمایش محلی (لوکال‌هاست) — بدون آن، Next dev منابعِ dev را از
    // اوریجین 127.0.0.1 مسدود می‌کند و هیدریشنِ صفحه‌ها انجام نمی‌شود.
    "127.0.0.1",
    "*.trycloudflare.com",
    "*.lhr.life",
    "*.pinggy.link",
    "*.a.free.pinggy.link",
    "linux.ferdowsi.cloud",
    "*.ferdowsi.cloud",
    "*.app.github.dev",
    "*.github.dev",
    "185.239.2.252",
    "95.38.177.36",
  ],

  async rewrites() {
    const tunnelApiRewrite = {
      source: "/__kardo_api/:path*",
      destination: `http://127.0.0.1:${apiPort}/:path*`,
    };
    if (devDesignerOrigin) {
      return [
        tunnelApiRewrite,
        { source: "/designer", destination: `${devDesignerOrigin}/` },
        { source: "/designer/", destination: `${devDesignerOrigin}/` },
        { source: "/designer/:path*", destination: `${devDesignerOrigin}/:path*` },
      ];
    }
    return [
      tunnelApiRewrite,
      { source: "/designer", destination: "/designer/index.html" },
      { source: "/designer/", destination: "/designer/index.html" },
    ];
  },

  typescript: {
    ignoreBuildErrors: true,
  },

  reactStrictMode: false,
};

export default nextConfig;
