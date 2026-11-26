<script lang="ts">
  import { m } from '$lib/paraglide/messages';
  import { page } from '$app/state';
  import { Badge, Button, Card, EmptyState, PageHeading, Table } from '$lib/ui';

  let { data, params } = $props();
  const lang = $derived(params.lang === 'fr' ? 'fr' : 'en');
  const nf = $derived(new Intl.NumberFormat(lang));
  const f = $derived(data.form);

  const categoryLabels: Record<string, () => string> = {
    armors: m.glossary_category_armors,
    bags: m.glossary_category_bags,
    crafting: m.glossary_category_crafting,
    weapons: m.glossary_category_weapons,
  };
  const categoryLabel = (id: string) => categoryLabels[id]?.() ?? id;
  const errorTexts: Record<string, () => string> = {
    database_error: m.craft_ranking_error_database_error,
    constants_missing: m.craft_ranking_error_constants_missing,
  };

  // Empty fields are left out of the URL: disabled controls are not submitted.
  function omitEmpty(event: SubmitEvent) {
    const form = event.currentTarget as HTMLFormElement;
    const skip = [...form.elements].filter(
      (el): el is HTMLInputElement | HTMLSelectElement =>
        (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) &&
        el.name !== '' &&
        (el.value === '' || (el instanceof HTMLInputElement && el.type === 'checkbox' && !el.checked)),
    );
    for (const el of skip) el.disabled = true;
    setTimeout(() => {
      for (const el of skip) el.disabled = false;
    });
  }

  const field =
    'min-h-11 rounded-[2px] border border-parchment/30 bg-iron px-2 text-parchment focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember';
  const label = 'flex flex-col gap-1 text-sm text-mist';
  const link =
    'inline-flex min-h-11 items-center underline hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember';

  const query = (entries: string[][]) =>
    entries.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  // Same query as the page, only one key replaced.
  function withParam(key: string, value: string): string {
    const entries = [...page.url.searchParams].filter(([k]) => k !== key);
    entries.push([key, value]);
    return `/${params.lang}/craft/ranking?${query(entries)}`;
  }
  const rowHref = (id: string) => {
    const entries = [
      ['item', id],
      ['craftCity', f.craftCity],
      ['buy', f.buyStrategy],
      ['sell', f.sellStrategy],
    ];
    if (f.focus) entries.push(['focus', '1']);
    if (f.premium) entries.push(['premium', '1']);
    return `/${params.lang}/craft?${query(entries)}`;
  };
  const from = $derived(f.offset + 1);
  const to = $derived(f.offset + data.rows.length);
  const hasPrev = $derived(f.offset > 0);
  const hasNext = $derived(f.offset + data.pageSize < data.total);
</script>

<svelte:head>
  <title>{m.craft_ranking_title()} · {m.common_app_name()}</title>
</svelte:head>

{#snippet select(name: string, testid: string | undefined, text: string, value: string, options: [string, string][])}
  <label class={label}>
    {text}
    <select {name} data-testid={testid} class={field}>
      {#each options as [v, t] (v)}
        <option value={v} selected={v === value}>{t}</option>
      {/each}
    </select>
  </label>
{/snippet}

{#snippet profitCell(v: number | null)}
  {#if v === null}
    <span>—</span> <span class="text-sm text-mist">{m.craft_ranking_no_price()}</span>
  {:else}
    <span class="font-mono {v < 0 ? 'text-crimson' : 'text-emerald'}">
      <span aria-hidden="true">{v < 0 ? '▼' : '▲'}</span>
      {v < 0 ? '-' : '+'}{nf.format(Math.abs(v))}
      <span class="sr-only">{v < 0 ? m.craft_ranking_loss() : m.craft_ranking_gain()}</span>
    </span>
  {/if}
{/snippet}

<main class="flex flex-col gap-4">
  <PageHeading title={m.craft_ranking_title()} />

  <Card>
    <form method="GET" onsubmit={omitEmpty} class="flex flex-wrap items-end gap-3">
      {@render select('category', 'ranking-category-select', m.craft_ranking_category_label(), f.category, [
        ['', m.craft_ranking_category_any()],
        ...data.categories.map((c: string): [string, string] => [c, categoryLabel(c)]),
      ])}
      {@render select(
        'craftCity',
        'ranking-city-select',
        m.craft_ranking_city_label(),
        f.craftCity,
        f.cities.map((c: string): [string, string] => [c, c]),
      )}
      {@render select('sort', 'ranking-sort-select', m.craft_ranking_sort_label(), f.sort, [
        ['profit', m.craft_ranking_sort_profit()],
        ['margin', m.craft_ranking_sort_margin()],
      ])}
      {@render select('buyStrategy', undefined, m.craft_ranking_buy_label(), f.buyStrategy, [
        ['instant', m.craft_ranking_strategy_instant()],
        ['order', m.craft_ranking_strategy_order()],
      ])}
      {@render select('sellStrategy', undefined, m.craft_ranking_sell_label(), f.sellStrategy, [
        ['instant', m.craft_ranking_strategy_instant()],
        ['order', m.craft_ranking_strategy_order()],
      ])}
      <label class="flex min-h-11 items-center gap-2 text-parchment">
        <input type="checkbox" name="focus" value="1" checked={f.focus} class="size-8" />
        {m.craft_ranking_focus_label()}
      </label>
      <label class="flex min-h-11 items-center gap-2 text-parchment">
        <input type="checkbox" name="premium" value="1" checked={f.premium} class="size-8" />
        {m.craft_ranking_premium_label()}
      </label>
      <Button type="submit">{m.craft_ranking_submit()}</Button>
    </form>
  </Card>

  {#if data.error}
    <div role="alert" data-testid="craft-error" class="rounded-[2px] border border-crimson p-4 text-crimson">
      <p class="font-display">{m.craft_ranking_error_title()}</p>
      <p>{errorTexts[data.error]?.() ?? data.error}</p>
    </div>
  {:else if f.category !== ''}
    {#if data.rows.length === 0}
      <EmptyState data-testid="ranking-empty" message={m.craft_ranking_empty()} />
    {:else}
      <div data-testid="ranking-table">
        <Table caption={m.craft_ranking_caption()}>
          {#snippet head()}
            <tr>
              <th scope="col" class="p-2">{m.craft_ranking_col_name()}</th>
              <th scope="col" class="p-2" aria-sort={f.sort === 'profit' ? 'descending' : undefined}>
                <!-- eslint-disable svelte/no-navigation-without-resolve -- locale-prefixed path, no base path -->
                <a href={withParam('sort', 'profit')} class={link}>{m.craft_ranking_col_batch()}</a>
              </th>
              <th scope="col" class="p-2">{m.craft_ranking_col_unit()}</th>
              <th scope="col" class="p-2" aria-sort={f.sort === 'margin' ? 'descending' : undefined}>
                <a href={withParam('sort', 'margin')} class={link}>{m.craft_ranking_col_margin()}</a>
                <!-- eslint-enable svelte/no-navigation-without-resolve -->
              </th>
            </tr>
          {/snippet}
          {#each data.rows as row (row.itemId)}
            <tr data-testid="ranking-row">
              <td class="p-2">
                <!-- eslint-disable svelte/no-navigation-without-resolve -- locale-prefixed path, no base path -->
                <a href={rowHref(row.itemId)} class={link}>{row.name}</a>
                <!-- eslint-enable svelte/no-navigation-without-resolve -->
                {#if row.stale}<Badge kind="stale" label={m.craft_ranking_stale()} />{/if}
              </td>
              <td class="p-2">{@render profitCell(row.profitPerBatch)}</td>
              <td class="p-2">{@render profitCell(row.profitPerUnit)}</td>
              <td class="p-2 font-mono">
                {#if row.margin === null}
                  <span>—</span> <span class="text-sm text-mist">{m.craft_ranking_no_price()}</span>
                {:else}
                  {nf.format(row.margin)} %
                {/if}
              </td>
            </tr>
          {/each}
        </Table>
      </div>
      <nav class="flex items-center gap-4 text-sm text-mist">
        <!-- eslint-disable svelte/no-navigation-without-resolve -- locale-prefixed path, no base path -->
        {#if hasPrev}
          <a href={withParam('offset', String(Math.max(0, f.offset - data.pageSize)))} class={link}>
            {m.craft_ranking_prev()}
          </a>
        {/if}
        <span>{m.craft_ranking_page({ from, to, total: data.total })}</span>
        {#if hasNext}
          <a href={withParam('offset', String(f.offset + data.pageSize))} class={link}>{m.craft_ranking_next()}</a>
        {/if}
        <!-- eslint-enable svelte/no-navigation-without-resolve -->
      </nav>
    {/if}
  {/if}
</main>
