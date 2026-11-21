import adapter from '@sveltejs/adapter-node';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),
  kit: {
    adapter: adapter({ out: 'build' }),
    // Kit's own origin check compares schemes, but adapter-node assumes https without ORIGIN/PROTOCOL_HEADER: the
    // handle hook checks the host instead (`sameHostForms`).
    csrf: { checkOrigin: false },
    // svelte-check also type-checks the Bun importer and dev scripts.
    typescript: {
      config: (tsconfig) => {
        tsconfig.include.push('../importer/**/*.ts', '../scripts/**/*.ts');
      },
    },
  },
};

export default config;
