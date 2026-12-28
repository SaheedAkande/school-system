import path from "node:path";
import { fileURLToPath } from "node:url";
 
// The project folder (one level above src)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
 
export const config = {
  port: Number(process.env.PORT) || 3001,
  clientOrigin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  databaseUrl: process.env.DATABASE_URL,
  schoolSlug: process.env.SCHOOL_SLUG || "my-school",
  migrationsDir: path.join(root, "migrations"),
  seedPath: path.join(root, "data", "seed.json"),
  sessionHours: Number(process.env.SESSION_HOURS) || 8,
  cookieSecure: process.env.COOKIE_SECURE === "true"
};