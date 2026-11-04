import path from "node:path";
import { fileURLToPath } from "node:url";

// The project folder (one level above src)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const config = {
  port: Number(process.env.PORT) || 3001,
  clientOrigin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  dbPath: process.env.DB_PATH || path.join(root, "data", "db.json"),
  seedPath: path.join(root, "data", "seed.json")
};
