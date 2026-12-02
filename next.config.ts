import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Pages merged into others, and routes from earlier layouts.
  async redirects() {
    const moved: [string, string][] = [
      ["/budget", "/categories"],
      ["/planning/upcoming", "/categories"],
      ["/settings/categories", "/categories"],
      ["/settings/rules", "/categories"],
      ["/settings/salary", "/settings"],
      ["/planning/commitments", "/recurring"],
      ["/planning/recurring", "/recurring"],
      ["/transactions/debts", "/recurring"],
      ["/projects", "/transactions/tags"],
      ["/planning/projects", "/transactions/tags"],
      ["/planning/tags", "/transactions/tags"],
      ["/bills", "/accounts"],
      ["/transactions/bills", "/accounts"],
      ["/net-worth", "/accounts"],
      ["/reserves", "/goals"],
      ["/planning/reserves", "/goals"],
      ["/debts", "/recurring"],
      ["/planning/debts", "/recurring"],
      ["/rules", "/categories"],
      ["/data", "/settings/data"],
      ["/cash-flow", "/"],
      ["/month", "/"],
      ["/installments", "/recurring"],
      ["/cards", "/accounts"],
    ];
    return [
      // The Orçamento became Categorias; the month (?m=) is carried over on its own.
      { source: "/planning", destination: "/categories", permanent: false },
      { source: "/accounts/:id/bills", destination: "/accounts?card=:id", permanent: false },
      ...moved.map(([source, destination]) => ({ source, destination, permanent: false })),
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
