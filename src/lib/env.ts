import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.url(),
  ALLOWED_EMAIL: z.string().trim().toLowerCase().pipe(z.email()),
  CRON_SECRET: z.string().min(16),
});

export const env = schema.parse(process.env);
