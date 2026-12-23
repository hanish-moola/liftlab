import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Worktrees sit inside the main checkout, so Next would otherwise guess the wrong root.
  turbopack: { root: import.meta.dirname },
};

export default nextConfig;
