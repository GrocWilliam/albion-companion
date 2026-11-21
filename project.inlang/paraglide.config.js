// Paraglide compiler options, read by both `paraglide-js compile` (Makefile) and the Vite plugin.
// `custom-path` takes the locale from the first path segment (registered in src/hooks.server.ts and src/hooks.client.ts).
import { defineConfig } from '@inlang/paraglide-js';

export default defineConfig({
  outdir: './src/lib/paraglide',
  strategy: ['custom-path', 'baseLocale'],
  emitReadme: false,
});
