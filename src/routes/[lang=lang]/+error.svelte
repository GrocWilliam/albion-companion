<script lang="ts">
  import { page } from '$app/state';
  import { m } from '$lib/paraglide/messages';
</script>

<svelte:head>
  <title>{page.status} · {m.common_app_name()}</title>
</svelte:head>

<main data-testid="error-page" class="flex flex-col items-center gap-3 py-16 text-center">
  <p data-testid="error-status" class="font-display text-5xl text-gold">{page.status}</p>
  <p class="text-xl text-parchment">{page.status === 404 ? m.common_error_not_found() : m.common_error_generic()}</p>
</main>
