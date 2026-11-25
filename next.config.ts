import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // Silence Turbopack's workspace-root guess: a sibling pnpm-workspace.yaml isn't ours.
  turbopack: { root: process.cwd() },
  // Server Actions default to a 1MB request body — document uploads (case/contract
  // documents-actions.ts) validate against MAX_UPLOAD_BYTES (25MB, lib/validation/document.ts)
  // but were hitting this lower transport-level cap first, failing with a cryptic
  // "Body exceeded 1 MB limit" runtime error on any real document (2026-11-12).
  experimental: { serverActions: { bodySizeLimit: "26mb" } },
  // Baseline headers now; strict CSP and rate limiting land in Phase 13 (hardening).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          // camera/microphone scoped to our own origin — video calls (case Discussion) need them;
          // geolocation stays fully blocked since nothing in the app uses it.
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
