<script lang="ts">
  import { m } from '$lib/paraglide/messages';
  import { Badge, Button, EmptyState, ItemSlot, Table } from '$lib/ui';

  let { data, params } = $props();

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
  <h1 class="font-display text-2xl text-gold">{m.common_nav_market()}</h1>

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

  <p data-testid="market-result-count" class="text-sm text-mist">{m.market_result_count({ count: data.total })}</p>

  {#if data.items.length === 0}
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
          </tr>
        {/snippet}
        {#each data.items as item (item.id)}
          <tr data-testid="market-result-row">
            <td class="p-2"><ItemSlot src={item.icon} alt="" size={32} /></td>
            <td class="p-2">
              <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- locale-prefixed path, no base path -->
              <a href="/{params.lang}/market/{item.id}" class="text-mist hover:text-gold">{item.name}</a>
            </td>
            <td class="p-2"><Badge kind="tier" label={`T${item.tier}`} /></td>
            <td class="p-2">{item.category ? label(item.category) : ''}</td>
          </tr>
        {/each}
      </Table>
    </div>
  {/if}
</main>
