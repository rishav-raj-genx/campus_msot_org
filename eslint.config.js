// Root ESLint config: one lint pass over the whole workspace (`pnpm lint`).
import { defineConfig } from "eslint/config";
import globals from "globals";

import { base, nextjs } from "@campus-msot/config/eslint";

export default defineConfig(
  base({ tsconfigRootDir: import.meta.dirname }),
  nextjs({ rootDir: "apps/web" }),
  {
    name: "campus-msot/node-scripts",
    files: ["apps/worker/**/*.{js,ts}", "**/*.config.{js,mjs,ts}", "eslint.config.js"],
    languageOptions: { globals: globals.node },
  },
);
