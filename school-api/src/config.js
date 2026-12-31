import path from "node:path";
import { fileURLToPath } from "node:url";
 
// The project folder (one level above src)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
 
export const config = {
  port: Number(process.env.PORT) || 3001,
  clientOrigin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  databaseUrl: process.env.DATABASE_URL,
  migrationsDir: path.join(root, "migrations"),
  seedPath: path.join(root, "data", "seed.json"),
  sessionHours: Number(process.env.SESSION_HOURS) || 8,
  cookieSecure: process.env.COOKIE_SECURE === "true",
  // "sandbox" pretends to be a payment provider. A real server must use a real one.
  paymentProvider: process.env.PAYMENT_PROVIDER || "sandbox",
  paymentWebhookSecret: process.env.PAYMENT_WEBHOOK_SECRET || "dev-only-secret-change-me",
  // Only used by the seed scripts and tests that build the sample school.
  // The running server does not know about any particular school.
  demoSchoolSlug: "my-school"
};