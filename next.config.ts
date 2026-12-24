import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }, {
      // Next applies configured headers before the route handler's headers.
      source: "/api/auth/callback",
      headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
    }];
  },
  // Worktrees sit inside the main checkout, so Next would otherwise guess the wrong root.
  turbopack: { root: import.meta.dirname },
};

export default nextConfig;
