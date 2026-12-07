// Shared ESLint configuration for every JavaScript and TypeScript project.
// ESLint finds it by walking up from the project directory.
import js from '@eslint/js';
import nx from '@nx/eslint-plugin';
import nextPlugin from '@next/eslint-plugin-next';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/.source/**',
      'infra/**',
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  {
    languageOptions: {globals: {...globals.browser}},
  },
  {
    files: ['apps/home/**/*.{ts,tsx}'],
    plugins: {'@next/next': nextPlugin},
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs['core-web-vitals'].rules,
    },
  },
  {
    // Project boundaries: a project may import only projects whose tags its
    // own tags allow (AGENTS.md, Repository Layout). Resolved from the Nx
    // project graph, so no nx.json plugin is needed.
    files: ['**/*.{ts,tsx,js,jsx,mjs}'],
    plugins: {'@nx': nx},
    rules: {
      '@nx/enforce-module-boundaries': [
        'error',
        {
          enforceBuildableLibDependency: false,
          allow: [],
          depConstraints: [
            {sourceTag: 'type:app', onlyDependOnLibsWithTags: ['type:package']},
            {
              sourceTag: 'type:package',
              onlyDependOnLibsWithTags: ['type:package'],
            },
            {sourceTag: 'type:infra', onlyDependOnLibsWithTags: []},
            {sourceTag: 'type:repo', onlyDependOnLibsWithTags: []},
          ],
        },
      ],
    },
  },
  {
    // Google TypeScript Style Guide rules that gts (Google's TypeScript style
    // package) enables. gts itself is not installed: it pins ESLint 9.
    rules: {
      eqeqeq: ['error', 'always', {null: 'ignore'}],
      'no-var': 'error',
      'prefer-const': 'error',
      'prefer-arrow-callback': 'error',
      'block-scoped-var': 'error',
      '@typescript-eslint/array-type': ['error', {default: 'array-simple'}],
    },
  },
  {
    // Type-aware rule: needs the TypeScript project of each file.
    files: ['apps/**/*.{ts,tsx}', 'packages/**/*.{ts,tsx}'],
    languageOptions: {parserOptions: {projectService: true}},
    rules: {'@typescript-eslint/no-floating-promises': 'error'},
  },
  {
    // The guide: use named exports, no default exports. Next.js requires
    // default exports from route files and its config; PostCSS, ESLint and
    // Fumadocs MDX read their configuration from a default export.
    files: ['**/*.{ts,tsx,js,jsx,mjs}'],
    ignores: [
      'apps/home/app/**/{page,layout,loading,error,global-error,not-found,template,default}.tsx',
      'apps/home/app/**/{robots,sitemap}.ts',
      'apps/home/app/**/opengraph-image.tsx',
      'apps/home/next.config.ts',
      'apps/home/source.config.ts',
      '**/postcss.config.mjs',
      'eslint.config.mjs',
    ],
    rules: {
      'no-restricted-exports': [
        'error',
        {
          restrictDefaultExports: {
            direct: true,
            named: true,
            defaultFrom: true,
            namedFrom: true,
            namespaceFrom: true,
          },
        },
      ],
    },
  },
  prettier,
  {
    // Stock shadcn components, exactly as the CLI writes them and never
    // hand-edited (#337): turn off only the rules they trip.
    files: ['apps/home/components/ui/**/*.{ts,tsx}'],
    rules: {eqeqeq: 'off'},
  },
  {
    ignores: [
      'apps/home/next-env.d.ts',
      '.agents/skills/link-workspace-packages/**',
      '.agents/skills/nx-workspace/**',
      '.claude/skills/**',
      '.opencode/**',
    ],
  },
);
