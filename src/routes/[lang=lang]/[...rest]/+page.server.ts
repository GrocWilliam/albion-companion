import { error } from '@sveltejs/kit';

// Unknown paths under /<lang> 404 here so the language layout (header, footer) and its +error.svelte render.
export const load = () => {
  error(404, 'Not found');
};
