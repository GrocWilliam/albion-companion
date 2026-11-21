import { paraglideVitePlugin } from '@inlang/paraglide-js';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  // Compiler options (outdir, strategy) live in project.inlang/paraglide.config.js.
  plugins: [paraglideVitePlugin({ project: './project.inlang' }), tailwindcss(), sveltekit()],
});
