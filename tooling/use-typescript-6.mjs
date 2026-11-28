// Loaded before ESLint (see the root "lint" script). typescript-eslint and
// its helpers need TypeScript's JS API, which TypeScript 7 (what the apps
// build with) doesn't ship yet. While linting, every `typescript` import
// resolves to the TypeScript 6 installed in tooling/ instead.
import { createRequire, registerHooks } from "node:module";
import { pathToFileURL } from "node:url";

const typescript6 = pathToFileURL(createRequire(import.meta.url).resolve("typescript")).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "typescript") {
      return { url: typescript6, format: "commonjs", shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
