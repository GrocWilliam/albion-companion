<script lang="ts">
  import { onMount } from 'svelte';
  import { m } from '$lib/paraglide/messages';
  import { ageOf } from '$lib/age';
  import { getRecent } from '$lib/recent';
  import { Card, EmptyState, Freshness, ItemSlot } from '$lib/ui';

  let { data, params } = $props();

  const cards = [
    { id: 'armory', path: '/builds', title: m.common_nav_armory, text: m.common_home_card_armory_text },
    { id: 'market', path: '/market', title: m.common_nav_market, text: m.common_home_card_market_text },
    { id: 'forge', path: '/craft', title: m.common_nav_forge, text: m.common_home_card_forge_text },
  ];

  const freshness = $derived.by(() => {
    if (!data.lastImportAt) return m.common_home_freshness_none();
    const { unit, n } = ageOf(data.lastImportAt);
    const age =
      unit === 'min'
        ? m.common_home_age_min({ n })
        : unit === 'h'
          ? m.common_home_age_h({ n })
          : m.common_home_age_d({ n });
    return m.common_home_freshness_imported({ age });
  });

  let recent = $state<string[] | null>(null);
  onMount(() => {
    recent = getRecent();
  });
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- locale-prefixed paths, no base path -->

<svelte:head>
  <title>{m.common_app_name()}</title>
</svelte:head>

<section class="flex flex-col gap-6 py-6">
  <div class="flex flex-col gap-2">
    <h1 class="font-display text-3xl text-gold">{m.common_app_name()}</h1>
    <p>{m.common_home_tagline()}</p>
    <p data-testid="home-freshness"><Freshness label={freshness} stale={!data.lastImportAt} /></p>
  </div>

  <div class="grid gap-4 md:grid-cols-3">
    {#each cards as card (card.id)}
      <a
        href="/{params.lang}{card.path}"
        data-testid="home-card-{card.id}"
        class="block min-h-11 rounded-md hover:shadow-[0_0_12px_var(--color-ember)] focus-visible:outline-2 focus-visible:outline-ember"
      >
        <Card class="h-full">
          <h2 class="font-display text-xl text-gold">{card.title()}</h2>
          <p class="mt-2 text-sm">{card.text()}</p>
        </Card>
      </a>
    {/each}
  </div>

  <section data-testid="home-recent-items" class="flex flex-col gap-3">
    <h2 class="font-display text-xl text-gold">{m.common_home_recent_title()}</h2>
    {#if recent && recent.length > 0}
      <ul class="flex flex-wrap gap-3">
        {#each recent as id (id)}
          <li>
            <a
              href="/{params.lang}/market/{encodeURIComponent(id)}"
              data-testid="home-recent-item"
              class="flex items-center gap-2 text-mist"
            >
              <ItemSlot src={`https://render.albiononline.com/v1/item/${id}.png`} alt="" size={40} />
              <span>{id}</span>
            </a>
          </li>
        {/each}
      </ul>
    {:else if recent}
      <EmptyState data-testid="home-recent-empty" message={m.common_home_recent_empty()} />
    {/if}
  </section>
</section>
