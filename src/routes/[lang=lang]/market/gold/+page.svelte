<script lang="ts">
  import { goto } from '$app/navigation';
  import { navigating } from '$app/state';
  import { m } from '$lib/paraglide/messages';
  import { Card, colors, EmptyState, LineChart, PageHeading } from '$lib/ui';

  let { data, params } = $props();

  const lang = $derived(params.lang === 'fr' ? 'fr' : 'en');
  const periods = $derived([
    { value: '24h', label: m.market_period_24h() },
    { value: '7d', label: m.market_period_7d() },
    { value: '30d', label: m.market_period_30d() },
  ]);
  // Times in UTC, so server and browser render the same text.
  const dateTime = $derived(
    new Intl.DateTimeFormat(lang, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'UTC',
    }),
  );
  const time = $derived(new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }));
  const day = $derived(new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric', timeZone: 'UTC' }));
  const number = $derived(new Intl.NumberFormat(lang, { maximumFractionDigits: 0 }));
  const short = $derived(data.period === '24h');

  const series = $derived([{ id: 'gold', label: m.market_gold_series(), color: colors.gold, points: data.points }]);

  function choose(event: Event) {
    const value = (event.currentTarget as HTMLSelectElement).value;
    // eslint-disable-next-line svelte/no-navigation-without-resolve -- query-only change of the current page
    goto(`?period=${encodeURIComponent(value)}`, { keepFocus: true, noScroll: true });
  }
  const field =
    'min-h-11 rounded-[2px] border border-parchment/30 bg-iron px-2 text-parchment focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember';
</script>

<svelte:head>
  <title>{m.market_gold_title()} · {m.common_app_name()}</title>
</svelte:head>

<main class="flex flex-col gap-4">
  <PageHeading title={m.market_gold_title()} />

  <form method="GET" class="flex flex-wrap items-end gap-3">
    <label class="flex flex-col gap-1 text-sm text-mist">
      {m.market_period_label()}
      <select name="period" data-testid="market-period-select" class={field} onchange={choose}>
        {#each periods as p (p.value)}
          <option value={p.value} selected={data.period === p.value}>{p.label}</option>
        {/each}
      </select>
    </label>
    <noscript><button type="submit" class={field}>{m.market_period_apply()}</button></noscript>
  </form>

  <Card>
    <div
      aria-busy={navigating.to ? 'true' : 'false'}
      class={navigating.to ? 'animate-pulse opacity-60 motion-reduce:animate-none' : ''}
    >
      {#if data.error}
        <p role="alert" class="rounded-[2px] border border-crimson/60 p-4 text-crimson">{m.market_gold_error()}</p>
      {:else if data.points.length === 0}
        <EmptyState message={m.market_gold_empty()} />
      {:else}
        <LineChart
          data-testid="market-gold-chart"
          {series}
          formatX={(t) => dateTime.format(t)}
          formatTick={(t) => (short ? time : day).format(t)}
          formatY={(v) => number.format(v)}
          caption={m.market_gold_caption()}
          legendLabel={m.market_chart_legend()}
          timeHeader={m.market_chart_col_time()}
        />
      {/if}
    </div>
  </Card>
</main>
