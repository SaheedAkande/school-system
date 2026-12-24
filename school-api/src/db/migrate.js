import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
 
// Runs every .sql file in the migrations folder that has not run yet,
// in name order. Each file runs inside a transaction: all or nothing.
export async function migrate(pool, migrationsDir) {
  await pool.query(
    "CREATE TABLE IF NOT EXISTS schema_migrations (" +
      "filename TEXT PRIMARY KEY, " +
      "applied_at TIMESTAMPTZ NOT NULL DEFAULT now())"
  );
 
  const done = await pool.query("SELECT filename FROM schema_migrations");
  const alreadyApplied = new Set(done.rows.map((row) => row.filename));
 
  const files = (await readdir(migrationsDir)).filter((f) => f.endsWith(".sql")).sort();
  const applied = [];
 
  for (const file of files) {
    if (alreadyApplied.has(file)) continue;
 
    const sql = await readFile(path.join(migrationsDir, file), "utf-8");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (filename) VALUES ($1)", [file]);
      await client.query("COMMIT");
      applied.push(file);
    } catch (error) {
      await client.query("ROLLBACK");
      throw new Error("Migration " + file + " failed: " + error.message);
    } finally {
      client.release();
    }
  }
  return applied;
}