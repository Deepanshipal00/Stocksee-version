
import "server-only";

import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is missing");
}

const globalForPool = globalThis as unknown as {
  stockseeWritePool?: Pool;
};

function createPool() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 2,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 10000,
  });

  pool.on("error", (error) => {
    console.error("PostgreSQL idle connection error", error);
  });

  return pool;
}

const pool =
  globalForPool.stockseeWritePool ?? createPool();

if (process.env.NODE_ENV !== "production") {
  globalForPool.stockseeWritePool = pool;
}

export const writeDb = drizzle({ client: pool });
