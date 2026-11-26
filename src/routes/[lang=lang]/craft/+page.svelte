<script lang="ts">
  import { m } from '$lib/paraglide/messages';
  import { page } from '$app/state';
  import { Button, Card, EmptyState, PageHeading } from '$lib/ui';

  let { data, params } = $props();
  const lang = $derived(params.lang === 'fr' ? 'fr' : 'en');

  const nf = $derived(new Intl.NumberFormat(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const num = (v: number | null) => (v === null ? null : nf.format(v));
  const signed = (v: number) => (v < 0 ? '-' : '+') + nf.format(Math.abs(v));
  const stamp = (iso: string) => iso.slice(0, 16).replace('T', ' ') + ' UTC';

  const errorTexts: Record<string, () => string> = {
    database_error: m.craft_error_database_error,
    constants_missing: m.craft_error_constants_missing,
    recipe_cycle: m.craft_error_recipe_cycle,
    recipe_not_found: m.craft_error_recipe_not_found,
  };
  type W = { code: string; itemId: string; city?: string; date?: string };
  function warningText(w: W): string {
    const p = { item: data.names[w.itemId] ?? w.itemId, city: w.city ?? '', date: w.date ? stamp(w.date) : '' };
    switch (w.code) {
      case 'stale_price':
        return m.craft_warning_stale_price(p);
      case 'missing_price':
        return m.craft_warning_missing_price(p) + (w.date ? m.craft_warning_date(p) : '');
      case 'low_volume':
        return m.craft_warning_low_volume(p);
      default:
        return m.craft_warning_station_fee_unknown(p);
    }
  }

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
  // buyCity/sellCity follow craftCity unless the URL names them: the empty option keeps them out of the URL.
  const explicit = (key: string) => page.url.searchParams.get(key) ?? '';
  const f = $derived(data.form);
  const result = $derived(data.result);
  type Node = (typeof data)['result'] extends infer R ? (R extends { tree: infer T } ? T : never) : never;
  const nameOf = (id: string) => data.names[id] ?? id;
  function toggleHref(id: string, mode: string): string {
    const entries = [...page.url.searchParams].filter(([k]) => k !== 'craft');
    const at = [...page.url.searchParams].findIndex(([k]) => k === 'craft');
    const current = (page.url.searchParams.get('craft') ?? '').split(',').filter(Boolean);
    const ids = (mode === 'craft' ? current.filter((x) => x !== id) : [...current.filter((x) => x !== id), id]).sort();
    if (ids.length > 0) entries.splice(at < 0 ? entries.length : at, 0, ['craft', ids.join(',')]);
    const sp = entries.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
    return `/${params.lang}/craft?${sp}`;
  }
  const itemHref = (id: string) => `/${params.lang}/craft?${new URLSearchParams({ item: id })}`;
</script>

<svelte:head>
  <title>{m.common_nav_forge()} · {m.common_app_name()}</title>
</svelte:head>

{#snippet citySelect(name: string, testid: string, cities: string[], value: string, text: string, same = false)}
  <label class={label}>
    {text}
    <select {name} data-testid={testid} class={field}>
      {#if same}<option value="" selected={value === ''}>{m.craft_same_city()}</option>{/if}
      {#each cities as c (c)}
        <option value={c} selected={c === value}>{c}</option>
      {/each}
    </select>
  </label>
{/snippet}

{#snippet strategy(name: string, value: string, text: string)}
  <label class={label}>
    {text}
    <select {name} data-testid="craft-{name}-select" class={field}>
      <option value="instant" selected={value === 'instant'}>{m.craft_strategy_instant()}</option>
      <option value="order" selected={value === 'order'}>{m.craft_strategy_order()}</option>
    </select>
  </label>
{/snippet}

{#snippet money(text: string, value: number | null, testid?: string)}
  <div class="flex flex-col">
    <dt class="text-sm text-mist">{text}</dt>
    <dd class="font-mono text-lg" data-testid={testid}>
      {#if value === null}
        <span>—</span> <span class="text-sm text-mist">{m.craft_missing_price()}</span>
      {:else}
        {num(value)}
      {/if}
    </dd>
  </div>
{/snippet}

{#snippet treeNode(node: Node, root: boolean)}
  <li class="flex flex-col gap-1">
    <div class="flex flex-wrap items-baseline gap-x-3">
      <span class="text-parchment">{nameOf(node.itemId)}</span>
      <span class="text-sm text-mist">{m.craft_tree_quantity({ quantity: node.quantity })}</span>
      <span class="font-mono">{m.craft_tree_unit_cost()} {num(node.unitCost) ?? '—'}</span>
      {#if node.mode === 'buy' && node.price}
        <span class="text-sm text-mist">
          {node.price.city}{node.price.date ? ` · ${stamp(node.price.date)}` : ''}
        </span>
      {/if}
      {#if !root && node.craftable}
        <!-- eslint-disable svelte/no-navigation-without-resolve -- locale-prefixed path, no base path -->
        <a
          href={toggleHref(node.itemId, node.mode)}
          data-testid="craft-tree-toggle"
          class="inline-flex min-h-11 items-center text-mist underline hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
        >
          {node.mode === 'craft' ? m.craft_tree_buy() : m.craft_tree_craft()}
        </a>
        <!-- eslint-enable svelte/no-navigation-without-resolve -->
      {/if}
    </div>
    {#if node.mode === 'craft' || root}
      <ul class="ml-4 flex flex-col gap-1 border-l border-parchment/30 pl-3">
        {#each node.children as child (child.itemId)}
          {@render treeNode(child, false)}
        {/each}
      </ul>
    {/if}
  </li>
{/snippet}

<main class="flex flex-col gap-4">
  <PageHeading title={m.common_nav_forge()} />

  <Card>
    <form method="GET" onsubmit={omitEmpty} class="flex flex-wrap items-end gap-3">
      <label class="{label} min-w-0 flex-1 basis-full sm:basis-60">
        {m.craft_item_label()}
        <input type="text" name="item" value={f.item ?? ''} data-testid="craft-item-input" class={field} />
      </label>
      <label class={label}>
        {m.craft_batches_label()}
        <input
          type="number"
          name="batches"
          min="1"
          max="10000"
          step="1"
          value={f.batches}
          data-testid="craft-batches"
          class={field}
        />
      </label>
      {@render citySelect('craftCity', 'craft-city-select', f.cities.crafting, f.craftCity, m.craft_city_label())}
      {@render citySelect(
        'buyCity',
        'craft-buy-city-select',
        f.cities.crafting,
        explicit('buyCity'),
        m.craft_buy_city_label(),
        true,
      )}
      {@render citySelect(
        'sellCity',
        'craft-sell-city-select',
        f.cities.all,
        explicit('sellCity'),
        m.craft_sell_city_label(),
        true,
      )}
      {@render strategy('buy', f.buy, m.craft_buy_label())}
      {@render strategy('sell', f.sell, m.craft_sell_label())}
      <label class={label}>
        {m.craft_fee_label()}
        <input type="number" name="fee" min="0" step="any" value={f.fee ?? ''} data-testid="craft-fee" class={field} />
      </label>
      <label class="flex min-h-11 items-center gap-2 text-parchment">
        <input type="checkbox" name="focus" value="1" checked={f.focus} data-testid="craft-focus" class="size-8" />
        {m.craft_focus_label()}
      </label>
      <label class="flex min-h-11 items-center gap-2 text-parchment">
        <input
          type="checkbox"
          name="premium"
          value="1"
          checked={f.premium}
          data-testid="craft-premium"
          class="size-8"
        />
        {m.craft_premium_label()}
      </label>
      {#if f.craft}<input type="hidden" name="craft" value={f.craft} />{/if}
      <Button type="submit">{m.craft_submit()}</Button>
    </form>
  </Card>

  {#if data.error}
    <div role="alert" data-testid="craft-error" class="rounded-[2px] border border-crimson p-4 text-crimson">
      <p class="font-display">{m.craft_error_title()}</p>
      <p>{errorTexts[data.error]?.() ?? data.error}</p>
    </div>
  {:else if data.candidates}
    {#if data.candidates.length === 0}
      <EmptyState data-testid="craft-empty" message={m.craft_no_match()} />
    {:else}
      <section class="flex flex-col gap-2">
        <h2 class="font-display text-xl text-gold">{m.craft_candidates()}</h2>
        <ul class="flex flex-col gap-1">
          {#each data.candidates as c (c.id)}
            <li>
              <!-- eslint-disable svelte/no-navigation-without-resolve -- locale-prefixed path, no base path -->
              <a
                href={itemHref(c.id)}
                data-testid="craft-item-option"
                class="inline-flex min-h-11 items-center text-mist hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
              >
                {c.name}
                <span class="ml-2 text-sm text-mist">{c.id}</span>
              </a>
              <!-- eslint-enable svelte/no-navigation-without-resolve -->
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  {:else if result}
    {@const profit = result.perBatch.profit}
    <section data-testid="craft-result" class="flex flex-col gap-4">
      <h2 class="font-display text-xl text-gold">{data.names[result.itemId] ?? result.itemId}</h2>

      {#if result.stale}
        <div role="status" data-testid="craft-stale-banner" class="rounded-[2px] border border-gold p-3 text-gold">
          {m.craft_stale_banner()}
        </div>
      {/if}

      <dl class="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {@render money(m.craft_resource_cost(), result.perBatch.resourceCost)}
        {@render money(m.craft_station_fee(), result.perBatch.stationFee)}
        {@render money(m.craft_revenue(), result.perBatch.revenue)}
        <div class="flex flex-col">
          <dt class="text-sm text-mist">{m.craft_profit_batch()}</dt>
          <dd class="font-mono text-lg {profit === null ? '' : profit < 0 ? 'text-crimson' : 'text-emerald'}">
            {#if profit === null}
              <span data-testid="craft-profit">—</span>
              <span class="text-sm text-mist">{m.craft_missing_price()}</span>
            {:else}
              <span aria-hidden="true">{profit < 0 ? '▼' : '▲'}</span>
              <span data-testid="craft-profit">{signed(profit)}</span>
              <span class="text-sm">{profit < 0 ? m.craft_loss() : m.craft_gain()}</span>
            {/if}
          </dd>
        </div>
        {@render money(m.craft_profit_unit(), result.perUnit)}
        <div class="flex flex-col">
          <dt class="text-sm text-mist">{m.craft_margin()}</dt>
          <dd class="font-mono text-lg" data-testid="craft-margin">
            {#if result.marginPct === null}
              <span>—</span> <span class="text-sm text-mist">{m.craft_missing_price()}</span>
            {:else}
              {num(result.marginPct)} %
            {/if}
          </dd>
        </div>
      </dl>

      {#if result.warnings.length > 0}
        <section class="flex flex-col gap-1">
          <h3 class="font-display text-gold">{m.craft_warnings()}</h3>
          <ul class="flex flex-col gap-1 text-sm">
            {#each result.warnings as w, i (i)}
              <li data-testid="craft-warning">{warningText(w)}</li>
            {/each}
          </ul>
        </section>
      {/if}

      <section class="flex flex-col gap-1">
        <h3 class="font-display text-gold">{m.craft_tree_title()}</h3>
        <ul data-testid="craft-tree" class="flex flex-col gap-1">
          {@render treeNode(result.tree, true)}
        </ul>
      </section>

      <section class="flex flex-col gap-1 overflow-x-auto">
        <h3 class="font-display text-gold">{m.craft_shopping_title()}</h3>
        <table data-testid="craft-shopping-list" class="w-full border-collapse text-left text-sm">
          <thead>
            <tr class="text-mist">
              <th class="p-2">{m.craft_shopping_item()}</th>
              <th class="p-2">{m.craft_shopping_quantity()}</th>
              <th class="p-2">{m.craft_shopping_cities()}</th>
            </tr>
          </thead>
          <tbody>
            {#each result.shoppingList as row (row.itemId)}
              <tr class="border-t border-parchment/20 align-top">
                <td class="p-2">{nameOf(row.itemId)}</td>
                <td class="p-2 font-mono">{row.quantity}</td>
                <td class="p-2">
                  <ul class="flex flex-col gap-1">
                    {#each row.cities as c (c.city)}
                      <li
                        class="flex flex-wrap gap-x-3 {c.city === row.cheapestCity
                          ? 'border-l-2 border-gold pl-2'
                          : 'pl-2'}"
                      >
                        <span>{c.city}</span>
                        <span class="font-mono">{m.craft_shopping_unit({ price: nf.format(c.unitPrice) })}</span>
                        <span class="font-mono">{m.craft_shopping_cost({ cost: nf.format(c.cost) })}</span>
                        {#if c.date}<span class="text-mist">{stamp(c.date)}</span>{/if}
                        {#if c.city === row.cheapestCity}<span class="text-gold">
                            ★ {m.craft_shopping_cheapest()}
                          </span>{/if}
                      </li>
                    {/each}
                  </ul>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </section>

      <p class="text-sm text-mist" data-testid="craft-constants-version">
        {m.craft_constants_version({ version: result.constantsVersion })}
      </p>
    </section>
  {/if}
</main>
