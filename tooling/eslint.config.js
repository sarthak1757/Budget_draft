// ESLint for the whole repo (run from the root: npm run lint).
// Lives in tooling/ because typescript-eslint needs TypeScript 6's JS API,
// which only this package installs (the apps build with TypeScript 7).
import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

const root = new URL("..", import.meta.url).pathname;

// Config file patterns are relative to the repo root, not to tooling/.
const atRoot = (config) => ({ ...config, basePath: root });

export default defineConfig(
  [
    globalIgnores(["**/dist/**", "**/node_modules/**", "**/coverage/**", "tooling/**", "e2e/test-results/**", "e2e/playwright-report/**"]),
    {
      files: ["**/*.{ts,tsx}"],
      extends: [js.configs.recommended, tseslint.configs.recommended],
      languageOptions: {
        parserOptions: {
          // The two config files sit outside every tsconfig's "include".
          projectService: { allowDefaultProject: ["client/vite.config.ts", "server/vitest.config.ts"] },
          tsconfigRootDir: root,
        },
      },
      rules: {
        // Checked with type information: a promise nobody waits for or handles.
        "@typescript-eslint/no-floating-promises": "error",
        "@typescript-eslint/no-misused-promises": ["error", { checksVoidReturn: { attributes: false } }],
        "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
        "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" }],
        eqeqeq: ["error", "always"],
        "no-console": "error", // the server logs with pino; the client has nothing to say in the console
      },
    },
    {
      files: ["client/**/*.{ts,tsx}"],
      extends: [reactHooks.configs.flat["recommended-latest"]],
      languageOptions: { globals: globals.browser },
      rules: {
        // These two are written for the React Compiler, which this app doesn't use.
        // Resetting a timer or a loading flag in an effect, and reading the clock
        // while rendering a countdown, are deliberate here.
        "react-hooks/set-state-in-effect": "off",
        "react-hooks/purity": "off",
        // The browser console is for real problems (a bad seed file, a crash,
        // falling back to bundled data), not for leftover debug logs.
        "no-console": ["error", { allow: ["error", "warn", "info"] }],
      },
    },
    {
      files: ["server/**/*.ts", "shared/**/*.ts", "e2e/**/*.ts"],
      languageOptions: { globals: globals.node },
    },
    {
      // Scripts talk to a person in a terminal.
      files: ["server/src/scripts/**", "server/build.mjs", "e2e/**"],
      rules: { "no-console": "off" },
    },
    {
      files: ["**/*.{js,mjs,cjs}"],
      extends: [js.configs.recommended],
      languageOptions: { globals: globals.node },
    },
    // Formatting is Prettier's job; this switches off the rules that would fight it.
    prettier,
  ].map(atRoot),
);
