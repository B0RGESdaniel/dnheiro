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
      ["/bills", "/transactions/bills"],
      ["/reserves", "/net-worth"],
      ["/planning/reserves", "/net-worth"],
      ["/debts", "/recurring"],
      ["/planning/debts", "/recurring"],
      ["/investments", "/net-worth"],
      ["/accounts", "/settings"],
      ["/rules", "/categories"],
      ["/data", "/settings/data"],
      ["/cash-flow", "/"],
      ["/month", "/"],
      ["/goals", "/transactions/tags"],
      ["/installments", "/transactions/bills"],
      ["/cards", "/transactions/bills"],
    ];
    return [
      // The Orçamento became Categorias; the month (?m=) is carried over on its own.
      { source: "/planning", destination: "/categories", permanent: false },
      { source: "/accounts/:id/bills", destination: "/transactions/bills?card=:id", permanent: false },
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
