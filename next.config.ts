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
      ["/recurring", "/planning/recurring"],
      ["/projects", "/planning/tags"],
      ["/planning/projects", "/planning/tags"],
      ["/reserves", "/net-worth"],
      ["/planning/reserves", "/net-worth"],
      ["/debts", "/transactions/debts"],
      ["/planning/debts", "/transactions/debts"],
      ["/investments", "/net-worth"],
      ["/accounts", "/settings"],
      ["/categories", "/settings/categories"],
      ["/rules", "/settings/rules"],
      ["/data", "/settings/data"],
      ["/cash-flow", "/"],
      ["/month", "/"],
      ["/goals", "/planning/tags"],
      ["/installments", "/bills"],
      ["/cards", "/bills"],
    ];
    return [
      { source: "/accounts/:id/bills", destination: "/bills?card=:id", permanent: false },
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
