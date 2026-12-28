import { networkInterfaces } from "node:os";
import type { NextConfig } from "next";

// Next blocks dev-server assets for any host other than localhost. Allow this
// computer's own network addresses so an iPhone on the same Wi-Fi can load the app.
const lanAddresses = Object.values(networkInterfaces())
  .flatMap((entries) => entries ?? [])
  .filter((entry) => entry.family === "IPv4" && !entry.internal)
  .map((entry) => entry.address);

/** GitHub Pages serves a project from a folder, so the deploy workflow sets this to "/<repository>". */
const basePath = process.env.BASE_PATH ?? "";

const nextConfig: NextConfig = {
  // Plain files in out/, because GitHub Pages cannot run a server.
  output: "export",
  basePath,
  // Writes browse/index.html rather than browse.html, which static hosts serve reliably.
  trailingSlash: true,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  allowedDevOrigins: [...lanAddresses, "*.local"],
};

export default nextConfig;
