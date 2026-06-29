import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pdf-parse (pdfjs-dist) and mammoth use dynamic requires / Node built-ins that
  // must not be bundled by Turbopack — keep them external on the server.
  serverExternalPackages: ["pdf-parse", "mammoth"],
};

export default nextConfig;
