import { config } from "dotenv";

config({ path: ".env.local" });

const DEFAULT_CATEGORIES = [
  { name: "Alimentação", color: "#f97316" },
  { name: "Mercado", color: "#84cc16" },
  { name: "Transporte", color: "#0ea5e9" },
  { name: "Moradia", color: "#8b5cf6" },
  { name: "Contas e serviços", color: "#6366f1" },
  { name: "Assinaturas", color: "#ec4899" },
  { name: "Saúde", color: "#14b8a6" },
  { name: "Educação", color: "#eab308" },
  { name: "Lazer", color: "#f43f5e" },
  { name: "Compras", color: "#a855f7" },
  { name: "Tarifas", color: "#64748b" },
  { name: "Salário", color: "#22c55e" },
  { name: "Renda extra", color: "#10b981" },
  { name: "Reembolsos", color: "#06b6d4" },
  { name: "Rendimentos", color: "#3b82f6" },
  { name: "Outras receitas", color: "#4ade80" },
  { name: "Outros", color: "#94a3b8" },
];

async function main() {
  // Imported lazily so env is loaded before the db client validates it.
  const { db } = await import("./index");
  const { categories } = await import("./schema");
  await db.insert(categories).values(DEFAULT_CATEGORIES).onConflictDoNothing();
  console.log(`Seeded ${DEFAULT_CATEGORIES.length} categories`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
