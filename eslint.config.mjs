// @ts-check
import js from '@eslint/js';
import astro from 'eslint-plugin-astro';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig([
  globalIgnores(['dist/', '.*/']),
  js.configs.recommended,
  tseslint.configs.recommended,
  astro.configs.recommended,
  {
    rules: {
      // Undefined names are reported by `pnpm typecheck`.
      'no-undef': 'off',
      // Reading localStorage may throw; the page then works without it.
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
]);
