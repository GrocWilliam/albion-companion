<script lang="ts">
  import { m } from '$lib/paraglide/messages';
  import { addRecent } from '$lib/recent';
  import { ageOf } from '$lib/age';
  import { enhance } from '$app/forms';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import {
    Badge,
    Button,
    Card,
    colors,
    Divider,
    EmptyState,
    Freshness,
    ItemSlot,
    LineChart,
    PageHeading,
    Price,
    Table,
  } from '$lib/ui';

  let { data, params } = $props();
  const item = $derived(data.item);

  const categoryLabels: Record<string, () => string> = {
    armors: m.glossary_category_armors,
    bags: m.glossary_category_bags,
    crafting: m.glossary_category_crafting,
    weapons: m.glossary_category_weapons,
  };
  const label = (id: string) => categoryLabels[id]?.() ?? id;

  $effect(() => addRecent(item.id));

  const ageLabel = (date: string) => {
    const a = ageOf(date, new Date(data.now));
    return (a.unit === 'min' ? m.common_home_age_min : a.unit === 'h' ? m.common_home_age_h : m.common_home_age_d)({
      n: a.n,
    });
  };
  const actionUrl = (name: 'track' | 'untrack') => `?/${name}${page.url.search ? '&' + page.url.search.slice(1) : ''}`;
  type HistoryPoint = { ts: string; avgPrice: number | null; itemCount: number | null; locationId?: string };
  const PERIOD_MS = { '24h': 86_400_000, '7d': 7 * 86_400_000, '30d': 30 * 86_400_000 } as const;
  const palette = [
    colors.gold,
    colors.ember,
    colors.emerald,
    colors.mist,
    colors.parchment,
    colors.crimson,
    '#B58AE0',
    '#5BC0DE',
  ];
  const lang = $derived(params.lang === 'fr' ? 'fr' : 'en');
  let history = $state<{ status: 'loading' | 'ready' | 'error'; points: HistoryPoint[]; code: string }>({
    status: 'loading',
    points: [],
    code: '',
  });
  let hidden = $state<Record<string, boolean>>({});

  $effect(() => {
    const id = item.id;
    const { quality, scale, period } = data;
    const to = new Date();
    const from = new Date(to.getTime() - PERIOD_MS[period as keyof typeof PERIOD_MS]);
    const ctrl = new AbortController();
    history = { status: 'loading', points: [], code: '' };
    const query = new URLSearchParams({
      item: id,
      quality: String(quality),
      scale: String(scale),
      from: from.toISOString(),
      to: to.toISOString(),
    });
    fetch(`/api/prices/history?${query}`, { signal: ctrl.signal })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(typeof body.code === 'string' ? body.code : 'request_failed');
        return (body.points ?? []) as HistoryPoint[];
      })
      .then((points) => (history = { status: 'ready', points, code: '' }))
      .catch((e: Error) => {
        if (ctrl.signal.aborted) return;
        history = { status: 'error', points: [], code: e.message === 'Failed to fetch' ? 'request_failed' : e.message };
      });
    return () => ctrl.abort();
  });

  const cityNames = $derived(new Map(data.prices.map((p) => [p.city, p.name])));
  const citySeries = $derived.by(() => {
    const ids = [...new Set(history.points.map((p) => p.locationId ?? ''))];
    const order = data.prices.map((p) => p.city);
    return ids
      .map((cid) => ({
        id: cid,
        label: cityNames.get(cid) ?? cid,
        color: palette[Math.max(0, order.indexOf(cid)) % palette.length],
        points: history.points
          .filter((p) => (p.locationId ?? '') === cid)
          .map((p) => ({ t: Date.parse(p.ts), v: p.avgPrice, volume: p.itemCount })),
      }))
      .sort((a, b) => a.label.localeCompare(b.label, lang));
  });
  const bars = $derived.by(() => {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- local to this derivation
    const byT = new Map<number, number>();
    for (const s of citySeries)
      if (!hidden[s.id])
        for (const p of s.points) {
          // collector timestamps of different cities differ by sub-minute noise: one bar per minute
          const t = Math.floor(p.t / 60_000) * 60_000;
          byT.set(t, (byT.get(t) ?? 0) + (p.volume ?? 0));
        }
    return [...byT.entries()].sort((a, b) => a[0] - b[0]).map(([t, v]) => ({ t, v }));
  });
  const dateTime = $derived(
    new Intl.DateTimeFormat(lang, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'UTC',
    }),
  );
  const number = $derived(new Intl.NumberFormat(lang, { maximumFractionDigits: 0 }));
  const periods = $derived([
    { value: '24h', label: m.market_period_24h() },
    { value: '7d', label: m.market_period_7d() },
    { value: '30d', label: m.market_period_30d() },
  ]);
  const scales = $derived([
    { value: '1', label: m.market_scale_1() },
    { value: '6', label: m.market_scale_6() },
    { value: '24', label: m.market_scale_24() },
  ]);
  function choose(key: 'period' | 'scale') {
    return (event: Event) => {
      // eslint-disable-next-line svelte/prefer-svelte-reactivity -- local, not reactive
      const next = new URLSearchParams(page.url.search);
      next.set(key, (event.currentTarget as HTMLSelectElement).value);
      // eslint-disable-next-line svelte/no-navigation-without-resolve -- locale-prefixed path, no base path
      void goto(`${page.url.pathname}?${next}`, { keepFocus: true, noScroll: true });
    };
  }
  const field = 'min-h-11 rounded-[2px] bg-iron px-2 text-parchment';

  function selectQuality(event: Event) {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- local, not reactive
    const next = new URLSearchParams(page.url.search);
    next.set('quality', (event.currentTarget as HTMLSelectElement).value);
    // eslint-disable-next-line svelte/no-navigation-without-resolve -- locale-prefixed path, no base path
    void goto(`${page.url.pathname}?${next}`);
  }
</script>

{#snippet value(cell: { value: number | null; date: string | null; stale: boolean })}
  <td class="p-2 {cell.stale ? 'text-mist' : ''}">
    {#if cell.value === null}
      <span class="text-mist">{m.market_price_no_data()}</span>
    {:else}
      {#if cell.stale}
        <svg
          class="inline size-4"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          role="img"
          aria-label={m.market_price_stale()}
        >
          <circle cx="8" cy="8" r="6" stroke-dasharray="2 2" /><path d="M8 4.5V8l2.5 1.5" />
        </svg>
      {/if}
      <Price value={cell.value} locale={params.lang} />
    {/if}
  </td>
  <td class="p-2" data-testid="market-price-age">
    {#if cell.date}<Freshness label={ageLabel(cell.date)} stale={cell.stale} />{/if}
  </td>
{/snippet}

<svelte:head>
  <title>{item.name} · {m.common_app_name()}</title>
</svelte:head>

<section class="flex flex-col gap-4 py-6">
  <div class="flex items-center gap-4">
    <span data-testid="item-icon"><ItemSlot src={item.icon} alt={item.name} size={96} /></span>
    <div class="flex flex-col gap-2">
      <PageHeading title={item.name} testid="item-name" />
      <div class="flex flex-wrap items-center gap-2">
        <span data-testid="item-tier"><Badge kind="tier" label={m.market_item_tier({ tier: item.tier })} /></span>
        <span data-testid="item-enchantment">
          <Badge kind="quality" label={m.market_item_enchantment({ level: item.enchantment })} />
        </span>
        {#if item.category}
          <span data-testid="item-category" class="text-sm text-mist">{label(item.category)}</span>
        {/if}
      </div>
    </div>
    <div class="ml-auto flex flex-col gap-1">
      {#if item.recipes.length === 0}
        <p data-testid="item-no-recipe" class="text-parchment">{m.market_item_no_recipe()}</p>
      {:else}
        <h2 class="font-display text-xl text-gold">{m.market_item_recipe_title()}</h2>
        {#each item.recipes as recipe (recipe.variant)}
          <ul data-testid="item-recipe" class="flex flex-col gap-1">
            {#each recipe.resources as r (r.id)}
              <li data-testid="item-recipe-resource">
                {m.market_item_recipe_count({ count: r.count })}
                <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
                <a href="/{params.lang}/market/{r.id}" class="text-mist hover:text-gold">{r.name}</a>
              </li>
            {/each}
          </ul>
        {/each}
      {/if}
    </div>
  </div>
  <Divider />
  <div class="flex flex-wrap items-center gap-4">
    <h2 class="font-display text-xl text-gold">{m.market_price_title()}</h2>
    <label class="flex items-center gap-2 text-sm">
      {m.market_quality_label()}
      <select
        data-testid="market-quality-select"
        class="min-h-11 rounded-[2px] bg-iron px-2 text-parchment"
        value={String(data.quality)}
        onchange={selectQuality}
      >
        {#each [1, 2, 3, 4, 5] as q (q)}
          <option value={String(q)} selected={q === data.quality}>{m.market_quality_option({ n: q })}</option>
        {/each}
      </select>
    </label>
    <form method="POST" action={actionUrl(data.watched ? 'untrack' : 'track')} use:enhance class="ml-auto">
      <input type="hidden" name="itemId" value={item.id} />
      <Button type="submit" variant="secondary" data-testid="market-track-button">
        {data.watched ? m.market_untrack() : m.market_track()}
      </Button>
    </form>
  </div>
  <div data-testid="market-price-table">
    <Table caption={m.market_price_title()}>
      {#snippet head()}
        <tr>
          <th class="p-2">{m.market_price_col_city()}</th>
          <th class="p-2">{m.market_price_col_sell()}</th>
          <th class="p-2">{m.market_price_col_sell_age()}</th>
          <th class="p-2">{m.market_price_col_buy()}</th>
          <th class="p-2">{m.market_price_col_buy_age()}</th>
        </tr>
      {/snippet}
      {#each data.prices as row (row.city)}
        <tr data-testid="market-price-row">
          <th scope="row" class="p-2 font-normal">{row.name}</th>
          {@render value(row.sell)}
          {@render value(row.buy)}
        </tr>
      {/each}
    </Table>
  </div>
  <Divider />
  <div class="flex flex-wrap items-center gap-4">
    <h2 class="font-display text-xl text-gold">{m.market_history_title()}</h2>
    <label class="flex items-center gap-2 text-sm">
      {m.market_period_label()}
      <select data-testid="market-period-select" class={field} onchange={choose('period')}>
        {#each periods as p (p.value)}
          <option value={p.value} selected={p.value === data.period}>{p.label}</option>
        {/each}
      </select>
    </label>
    <label class="flex items-center gap-2 text-sm">
      {m.market_scale_label()}
      <select data-testid="market-scale-select" class={field} onchange={choose('scale')}>
        {#each scales as s (s.value)}
          <option value={s.value} selected={s.value === String(data.scale)}>{s.label}</option>
        {/each}
      </select>
    </label>
  </div>
  <Card>
    <div data-testid="market-history-chart" aria-busy={history.status === 'loading'}>
      {#if history.status === 'loading'}
        <div class="h-80 animate-pulse motion-reduce:animate-none rounded-[2px] bg-parchment/10" role="status">
          <span class="sr-only"></span>
        </div>
      {:else if history.status === 'error'}
        <p role="alert" class="rounded-[2px] border border-crimson/60 p-4 text-crimson">
          {m.market_history_error({ code: history.code })}
        </p>
      {:else if citySeries.length === 0}
        <EmptyState message={m.market_history_empty()} />
      {:else}
        <LineChart
          series={citySeries}
          {bars}
          bind:hiddenSeries={hidden}
          formatX={(t) => dateTime.format(t)}
          formatY={(v) => number.format(v)}
          caption={m.market_history_caption()}
          legendLabel={m.market_chart_legend()}
          volumeLabel={m.market_chart_col_volume()}
          timeHeader={m.market_chart_col_time()}
          pointTable={{
            seriesHeader: m.market_chart_col_city(),
            valueHeader: m.market_chart_col_price(),
            volumeHeader: m.market_chart_col_volume(),
          }}
        />
      {/if}
    </div>
  </Card>
</section>
