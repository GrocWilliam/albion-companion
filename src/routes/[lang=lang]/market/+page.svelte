<script lang="ts">
  import { m } from '$lib/paraglide/messages';
  import { enhance } from '$app/forms';
  import { page } from '$app/state';
  import { Badge, Button, Card, EmptyState, ItemSlot, PageHeading, Table } from '$lib/ui';

  let { data, params, form } = $props();

  // The action keeps the current filters in the URL, so the redirect lands on the same search.
  const actionUrl = (name: 'track' | 'untrack') => `?/${name}${page.url.search ? '&' + page.url.search.slice(1) : ''}`;

  const watched = $derived(new Set(data.watchlist.map((w: { itemId: string }) => w.itemId)));
  const priorityLabels = {
    high: m.market_watchlist_priority_high,
    normal: m.market_watchlist_priority_normal,
    low: m.market_watchlist_priority_low,
  };

  const categoryLabels: Record<string, () => string> = {
    armors: m.glossary_category_armors,
    bags: m.glossary_category_bags,
    crafting: m.glossary_category_crafting,
    weapons: m.glossary_category_weapons,
  };
  const label = (id: string) => categoryLabels[id]?.() ?? id;
  const tiers = [1, 2, 3, 4, 5, 6, 7, 8];
  const enchantments = [0, 1, 2, 3, 4];
  // Empty fields are left out of the URL: disabled controls are not submitted.
  function omitEmpty(event: SubmitEvent) {
    const form = event.currentTarget as HTMLFormElement;
    const empty = [...form.elements].filter(
      (el): el is HTMLInputElement | HTMLSelectElement =>
        (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) && el.name !== '' && el.value === '',
    );
    for (const el of empty) el.disabled = true;
    setTimeout(() => {
      for (const el of empty) el.disabled = false;
    });
  }
  const field =
    'min-h-11 rounded-[2px] border border-parchment/30 bg-iron px-2 text-parchment focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember';
</script>

<svelte:head>
  <title>{m.common_nav_market()} · {m.common_app_name()}</title>
</svelte:head>

<main class="flex flex-col gap-4">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <PageHeading title={m.common_nav_market()} />
    <!-- eslint-disable svelte/no-navigation-without-resolve -- locale-prefixed path, no base path -->
    <a
      href="/{params.lang}/market/gold"
      data-testid="market-gold-link"
      class="inline-flex min-h-11 items-center text-mist hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
    >
      {m.market_gold_link()}
    </a>
    <a
      href="/{params.lang}/market/routes"
      data-testid="market-routes-link"
      class="inline-flex min-h-11 items-center text-mist hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
    >
      {m.market_routes_link()}
    </a>
    <!-- eslint-enable svelte/no-navigation-without-resolve -->
  </div>

  <form method="GET" onsubmit={omitEmpty} class="flex flex-wrap items-end gap-3">
    <label class="flex min-w-0 flex-1 basis-full flex-col gap-1 text-sm text-mist sm:basis-60">
      {m.market_search_label()}
      <input type="search" name="q" value={data.filters.q} data-testid="market-search-input" class={field} />
    </label>
    <label class="flex flex-col gap-1 text-sm text-mist">
      {m.market_filter_tier()}
      <select name="tier" data-testid="market-filter-tier" class={field}>
        <option value="" selected={data.filters.tier === ''}>{m.market_filter_all()}</option>
        {#each tiers as t (t)}
          <option value={String(t)} selected={data.filters.tier === String(t)}>{t}</option>
        {/each}
      </select>
    </label>
    <label class="flex flex-col gap-1 text-sm text-mist">
      {m.market_filter_enchantment()}
      <select name="enchantment" data-testid="market-filter-enchantment" class={field}>
        <option value="" selected={data.filters.enchantment === ''}>{m.market_filter_all()}</option>
        {#each enchantments as e (e)}
          <option value={String(e)} selected={data.filters.enchantment === String(e)}>{e}</option>
        {/each}
      </select>
    </label>
    <label class="flex flex-col gap-1 text-sm text-mist">
      {m.market_filter_category()}
      <select name="category" data-testid="market-filter-category" class={field}>
        <option value="" selected={data.filters.category === ''}>{m.market_filter_all()}</option>
        {#each data.categories as c (c)}
          <option value={c} selected={data.filters.category === c}>{label(c)}</option>
        {/each}
      </select>
    </label>
    <Button type="submit" data-testid="market-search-submit">{m.market_search_submit()}</Button>
  </form>

  {#if form?.error}
    <p role="alert" data-testid="market-action-error" class="text-sm text-ember">{form.error}</p>
  {/if}

  <p data-testid="market-result-count" class="text-sm text-mist">{m.market_result_count({ count: data.total })}</p>

  {#if data.failed}
    <div role="alert" data-testid="market-error" class="rounded-[2px] border border-crimson bg-iron p-4 text-crimson">
      {m.market_error_database()}
    </div>
  {:else if data.items.length === 0}
    <EmptyState data-testid="market-empty" message={m.market_empty()} />
  {:else}
    <div data-testid="market-results">
      <Table caption={m.market_results_caption()}>
        {#snippet head()}
          <tr>
            <th class="p-2"><span class="sr-only">{m.market_results_caption()}</span></th>
            <th class="p-2">{m.market_col_name()}</th>
            <th class="p-2">{m.market_col_tier()}</th>
            <th class="p-2">{m.market_col_category()}</th>
            <th class="p-2"><span class="sr-only">{m.market_track()}</span></th>
          </tr>
        {/snippet}
        {#each data.items as item (item.id)}
          <tr data-testid="market-result-row">
            <td class="px-2 py-1"><ItemSlot src={item.icon} alt="" size={32} /></td>
            <td class="px-2 py-1">
              <!-- eslint-disable svelte/no-navigation-without-resolve -- locale-prefixed path, no base path -->
              <a
                href="/{params.lang}/market/{item.id}"
                class="inline-flex min-h-11 items-center text-mist hover:text-gold"
              >
                {item.name}
              </a>
              <!-- eslint-enable svelte/no-navigation-without-resolve -->
            </td>
            <td class="px-2 py-1"><Badge kind="tier" label={`T${item.tier}`} /></td>
            <td class="px-2 py-1">{item.category ? label(item.category) : ''}</td>
            <td class="px-2 py-1">
              <form method="POST" action={actionUrl('track')} use:enhance>
                <input type="hidden" name="itemId" value={item.id} />
                <Button
                  type="submit"
                  variant="secondary"
                  data-testid="market-track-button"
                  disabled={watched.has(item.id)}
                  aria-label={watched.has(item.id)
                    ? m.market_tracked_label({ name: item.name })
                    : m.market_track_label({ name: item.name })}
                >
                  {watched.has(item.id) ? m.market_tracked() : m.market_track()}
                </Button>
              </form>
            </td>
          </tr>
        {/each}
      </Table>
    </div>
  {/if}

  <Card>
    <section data-testid="market-watchlist" class="flex flex-col gap-3">
      <h2 class="font-display text-xl text-gold">{m.market_watchlist_title()}</h2>
      {#if data.watchlist.length === 0}
        <EmptyState message={m.market_watchlist_empty()} />
      {:else}
        <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {#each data.watchlist as w (w.itemId)}
            <li data-testid="market-watchlist-row" class="flex flex-wrap items-center gap-3">
              <!-- eslint-disable svelte/no-navigation-without-resolve -- locale-prefixed path, no base path -->
              <a
                href="/{params.lang}/market/{w.itemId}"
                class="inline-flex min-h-11 items-center text-mist hover:text-gold"
              >
                {w.name}
              </a>
              <!-- eslint-enable svelte/no-navigation-without-resolve -->
              <Badge kind="quality" label={priorityLabels[w.priority as 'high' | 'normal' | 'low']()} />
              <form method="POST" action={actionUrl('untrack')} use:enhance class="ml-auto">
                <input type="hidden" name="itemId" value={w.itemId} />
                <Button type="submit" variant="ghost" aria-label={m.market_watchlist_remove({ name: w.name })}>
                  {m.market_watchlist_remove_label()}
                </Button>
              </form>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  </Card>
</main>
