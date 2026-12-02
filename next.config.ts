import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Routes from the layout before the simplification, merged into the current screens.
  async redirects() {
    const moved: [string, string][] = [
      ["/planning/upcoming", "/categories"],
      ["/settings/categories", "/categories"],
      ["/settings/rules", "/categories"],
      ["/settings/salary", "/settings"],
      ["/planning/commitments", "/recurring"],
      ["/planning/recurring", "/recurring"],
      ["/transactions/debts", "/recurring"],
      ["/planning/projects", "/settings"],
      ["/planning/tags", "/settings"],
      ["/transactions/tags", "/settings"],
      ["/transactions/tags/:id", "/settings"],
      ["/transactions/bills", "/accounts"],
      ["/net-worth", "/accounts"],
      ["/planning/reserves", "/goals"],
      ["/planning/debts", "/recurring"],
      ["/settings/data", "/settings"],
    ];
    return [
      // The Orçamento became Categorias; the month (?m=) is carried over on its own.
      { source: "/planning", destination: "/categories", permanent: false },
      // The Inbox became the Revisão tab.
      { source: "/inbox", destination: "/transactions?tab=review", permanent: false },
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
