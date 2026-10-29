import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/**/*.test.{ts,tsx}"],
    fileParallelism: false,
  },
  resolve: {
    alias: {
      "@tejvion/shared": path.resolve(__dirname, "./shared/src/index.ts"),
    },
  },
});
