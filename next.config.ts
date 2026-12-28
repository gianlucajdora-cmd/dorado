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

/** GitHub Pages cannot run a server, so its workflow asks for plain files in out/. */
const isStatic = process.env.STATIC_EXPORT === "1";

const nextConfig: NextConfig = {
  output: isStatic ? "export" : undefined,
  // API routes are named route.server.ts, so that a static build leaves them out.
  pageExtensions: isStatic ? ["tsx", "ts"] : ["tsx", "ts", "server.ts"],
  basePath,
  // Writes browse/index.html rather than browse.html, which static hosts serve reliably.
  trailingSlash: true,
  env: { NEXT_PUBLIC_BASE_PATH: basePath, NEXT_PUBLIC_HAS_SERVER: isStatic ? "" : "1" },
  poweredByHeader: false,
  allowedDevOrigins: [...lanAddresses, "*.local"],
  ...(isStatic
    ? {}
    : {
        headers: async () => [
          {
            source: "/:path*",
            headers: [
              // Stream hosts must not learn which title page the request came from.
              { key: "Referrer-Policy", value: "same-origin" },
              { key: "X-Content-Type-Options", value: "nosniff" },
              { key: "X-Frame-Options", value: "DENY" },
            ],
          },
        ],
      }),
};

export default nextConfig;
