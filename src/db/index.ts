import { neon, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { env } from "@/lib/env";
import { retryingFetch } from "./retry-fetch";
import * as schema from "./schema";

neonConfig.fetchFunction = retryingFetch;

export const db = drizzle({ client: neon(env.DATABASE_URL), schema });
