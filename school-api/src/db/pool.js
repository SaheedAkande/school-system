import pg from "pg";
 
// One pool for the whole program. A pool keeps a few connections open
// and lends them out, which is much faster than reconnecting every time.
export function createPool(connectionString) {
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set. Add it to your .env file.");
  }
  const pool = new pg.Pool({ connectionString });
  pool.on("error", (error) => {
    console.error("Database pool error:", error.message);
  });
  return pool;
}