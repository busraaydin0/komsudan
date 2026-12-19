import path from "node:path";
import { defineConfig } from "vitest/config";

const demoReset = process.env.KOMSU_DEMO_RESET === "1";
const adminCreate = process.env.KOMSU_ADMIN_CREATE === "1";
const fileDb = demoReset || adminCreate;

export default defineConfig({
  test: {
    environment: "node",
    include: demoReset
      ? ["src/lib/db/demoReset.cli.ts"]
      : adminCreate
        ? ["src/lib/db/adminCreate.cli.ts"]
        : ["src/**/*.test.ts"],
    env: {
      KOMSU_DB_PATH: fileDb ? path.resolve(__dirname, "data/komsudan.db") : ":memory:",
      NODE_ENV: adminCreate
        ? process.env.NODE_ENV || "development"
        : demoReset
          ? "development"
          : "test",
      JWT_SECRET: process.env.JWT_SECRET || "test-jwt-secret-must-be-at-least-32-chars",
      // admin:create gerçek DB'ye yazar: demo admin / demo sipariş seed'i asla çalışmasın.
      ...(adminCreate ? { KOMSU_NO_DEMO_SEED: "1" } : {}),
    },
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
});

