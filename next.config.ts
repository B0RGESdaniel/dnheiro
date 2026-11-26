import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Pages merged into others.
  async redirects() {
    return [
      { source: "/cash-flow", destination: "/", permanent: false },
      { source: "/month", destination: "/", permanent: false },
      { source: "/net-worth", destination: "/investments", permanent: false },
      { source: "/goals", destination: "/projects", permanent: false },
      { source: "/installments", destination: "/bills", permanent: false },
      { source: "/cards", destination: "/bills", permanent: false },
      { source: "/accounts/:id/bills", destination: "/bills?card=:id", permanent: false },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
