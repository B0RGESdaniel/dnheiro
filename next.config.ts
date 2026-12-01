import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Pages merged into others, and the routes before the four areas (Início, Transações, Planejamento,
  // Patrimônio) + Ajustes.
  async redirects() {
    const moved: [string, string][] = [
      ["/budget", "/planning"],
      ["/recurring", "/planning/commitments"],
      ["/planning/recurring", "/planning/commitments"],
      ["/transactions/debts", "/planning/commitments"],
      ["/projects", "/transactions/tags"],
      ["/planning/projects", "/transactions/tags"],
      ["/planning/tags", "/transactions/tags"],
      ["/bills", "/transactions/bills"],
      ["/reserves", "/net-worth"],
      ["/planning/reserves", "/net-worth"],
      ["/debts", "/planning/commitments"],
      ["/planning/debts", "/planning/commitments"],
      ["/investments", "/net-worth"],
      ["/accounts", "/settings"],
      ["/categories", "/settings/categories"],
      ["/rules", "/settings/rules"],
      ["/data", "/settings/data"],
      ["/cash-flow", "/"],
      ["/month", "/"],
      ["/goals", "/transactions/tags"],
      ["/installments", "/transactions/bills"],
      ["/cards", "/transactions/bills"],
    ];
    return [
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
