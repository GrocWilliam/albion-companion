<script lang="ts">
  import { page } from '$app/state';
  import { m } from '$lib/paraglide/messages';
  import { PageHeading } from '$lib/ui';
</script>

<svelte:head>
  <title>{page.status} · {m.common_app_name()}</title>
</svelte:head>

<main data-testid="error-page" class="flex flex-col items-center gap-3 py-16 text-center">
  <PageHeading title={String(page.status)} testid="error-status" />
  <p class="text-xl text-parchment">{page.status === 404 ? m.common_error_not_found() : m.common_error_generic()}</p>
</main>
