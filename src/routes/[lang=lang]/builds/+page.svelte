<script lang="ts">
  import { onMount } from 'svelte';
  import { m } from '$lib/paraglide/messages';
  import { page } from '$app/state';
  import { EmptyState, PageHeading } from '$lib/ui';
  import { getSavedBuilds, type SavedBuild } from '$lib/savedBuilds';

  const lang = $derived(page.params.lang);
  let saved: SavedBuild[] = $state([]);

  onMount(() => {
    saved = getSavedBuilds();
  });
</script>

<svelte:head>
  <title>{m.common_nav_armory()} · {m.common_app_name()}</title>
</svelte:head>

<main class="flex flex-col gap-4">
  <PageHeading title={m.common_nav_armory()} />
  <!-- eslint-disable svelte/no-navigation-without-resolve -- locale-prefixed links, no base path -->
  <a
    data-testid="builds-new"
    href="/{lang}/builds/new"
    class="inline-flex min-h-11 w-fit items-center rounded-[2px] bg-gold px-4 font-medium text-ink hover:shadow-[0_0_12px_var(--color-ember)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
  >
    {m.builds_new()}
  </a>
  <section data-testid="builds-saved-list" class="flex flex-col gap-2" aria-label={m.builds_saved_title()}>
    <h2 class="font-display text-xl">{m.builds_saved_title()}</h2>
    {#each saved as b (b.slug)}
      <a
        data-testid="builds-saved-item"
        href="/{lang}/builds/{b.slug}"
        class="text-gold underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
      >
        {b.name}
      </a>
    {/each}
    {#if saved.length === 0}
      <EmptyState data-testid="builds-saved-empty" message={m.builds_saved_empty()} />
    {/if}
  </section>
  <!-- eslint-enable svelte/no-navigation-without-resolve -->
</main>
