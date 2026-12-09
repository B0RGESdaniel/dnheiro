import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.url(),
  ALLOWED_EMAIL: z.string().trim().toLowerCase().pipe(z.email()),
  CRON_SECRET: z.string().min(16),
  // Open Finance via Meu Pluggy. Optional: without them, sync is just unavailable.
  PLUGGY_CLIENT_ID: z.string().trim().optional(),
  PLUGGY_CLIENT_SECRET: z.string().trim().optional(),
  PLUGGY_ITEM_IDS: z
    .string()
    .optional()
    .transform((v) => (v ?? "").split(",").map((id) => id.trim()).filter(Boolean)),
  // Development: logs the database round trips of each page render (src/db/query-log.ts).
  DEBUG_QUERIES: z
    .string()
    .optional()
    .transform((v) => v === "1"),
});

export const env = schema.parse(process.env);
