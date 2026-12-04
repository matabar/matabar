// Shared ESLint configuration for every JavaScript and TypeScript project.
// ESLint finds it by walking up from the project directory.
import js from "@eslint/js"
import nx from "@nx/eslint-plugin"
import nextPlugin from "@next/eslint-plugin-next"
import reactHooks from "eslint-plugin-react-hooks"
import globals from "globals"
import tseslint from "typescript-eslint"

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/dist/**", "**/.next/**", "infra/**"] },
  js.configs.recommended,
  tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  {
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: ["apps/home/**/*.{ts,tsx}"],
    plugins: { "@next/next": nextPlugin },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs["core-web-vitals"].rules,
    },
  },
  {
    // Project boundaries: a project may import only projects whose tags its
    // own tags allow (AGENTS.md, Repository Layout). Resolved from the Nx
    // project graph, so no nx.json plugin is needed.
    files: ["**/*.{ts,tsx,js,jsx,mjs}"],
    plugins: { "@nx": nx },
    rules: {
      "@nx/enforce-module-boundaries": [
        "error",
        {
          enforceBuildableLibDependency: false,
          allow: [],
          depConstraints: [
            { sourceTag: "type:app", onlyDependOnLibsWithTags: ["type:package"] },
            { sourceTag: "type:package", onlyDependOnLibsWithTags: ["type:package"] },
            { sourceTag: "type:infra", onlyDependOnLibsWithTags: [] },
            { sourceTag: "type:repo", onlyDependOnLibsWithTags: [] },
          ],
        },
      ],
    },
  },
  { ignores: ["apps/home/next-env.d.ts"] }
)
