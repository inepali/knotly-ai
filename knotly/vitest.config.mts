import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // Same "@/..." alias as tsconfig, so tests can import app code.
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    // Playwright owns e2e/ (pnpm test:e2e); keep Vitest from picking up its *.spec.ts files.
    exclude: [...configDefaults.exclude, "e2e/**"],
  },
});
