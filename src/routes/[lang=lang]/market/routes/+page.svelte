<script lang="ts">
  import { ageOf } from '$lib/age';
  import { m } from '$lib/paraglide/messages';
  import { Badge, MapBackground, Button, EmptyState, Freshness, PageHeading, Price, Table } from '$lib/ui';

  let { data, params } = $props();

  const lang = $derived(params.lang === 'fr' ? 'fr' : 'en');
  const pct = $derived(new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }));

  const ageLabel = (date: string | null) => {
    if (date === null) return m.market_price_no_data();
    const a = ageOf(date, new Date(data.now));
    return (a.unit === 'min' ? m.common_home_age_min : a.unit === 'h' ? m.common_home_age_h : m.common_home_age_d)({
      n: a.n,
    });
  };
  const city = (id: string) => data.cityNames[id] ?? id;
  const errorText = (code: string) =>
    code === 'constants_missing' ? m.market_routes_error_constants() : m.market_routes_error_db();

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
  <title>{m.market_routes_title()} · {m.common_app_name()}</title>
</svelte:head>

<main class="relative isolate flex flex-col gap-4">
  <MapBackground />
  <PageHeading title={m.market_routes_title()} />

  <form method="GET" onsubmit={omitEmpty} class="flex flex-wrap items-end gap-3">
    <label class="flex flex-col gap-1 text-sm text-mist">
      {m.market_routes_kind()}
      <select name="kind" data-testid="routes-kind" class={field}>
        <option value="" selected={data.view.kind === 'item'}>{m.market_routes_kind_item()}</option>
        <option value="category" selected={data.view.kind === 'category'}>{m.market_routes_kind_category()}</option>
      </select>
    </label>
    <label class="flex min-w-0 flex-1 basis-full flex-col gap-1 text-sm text-mist sm:basis-60">
      {m.market_routes_q()}
      <input type="search" name="q" value={data.view.q} data-testid="routes-input" class={field} />
    </label>
    <label class="flex flex-col gap-1 text-sm text-mist">
      {m.market_routes_quality()}
      <select name="quality" class={field}>
        {#each [1, 2, 3, 4, 5] as n (n)}
          <option value={n === 1 ? '' : String(n)} selected={data.view.quality === n}>{n}</option>
        {/each}
      </select>
    </label>
    <label class="flex min-h-11 items-center gap-2 text-sm text-mist">
      <input type="checkbox" name="premium" value="1" checked={data.view.premium} class="size-8" />
      {m.market_routes_premium()}
    </label>
    <Button type="submit">{m.market_routes_submit()}</Button>
  </form>

  {#if data.error}
    <p role="alert" data-testid="routes-error" class="rounded-[2px] border border-crimson/60 p-4 text-crimson">
      {errorText(data.error)} ({data.error})
    </p>
  {:else if data.searched}
    {#if data.rows.length === 0}
      <EmptyState data-testid="routes-empty" message={m.market_routes_empty()} />
    {:else}
      <div data-testid="routes-table">
        <Table caption={m.market_routes_caption()}>
          {#snippet head()}
            <tr>
              <th class="p-2">{m.market_routes_col_item()}</th>
              <th class="p-2">{m.market_routes_col_buy()}</th>
              <th class="p-2">{m.market_routes_col_sell()}</th>
              <th class="p-2">{m.market_routes_col_margin()}</th>
              <th class="p-2">{m.market_routes_col_pct()}</th>
              <th class="p-2">{m.market_routes_col_age()}</th>
            </tr>
          {/snippet}
          {#each data.rows as row (row.itemId)}
            <tr data-testid="routes-row" class={row.stale ? 'text-mist' : ''}>
              <td class="p-2">{row.name}</td>
              <td class="p-2">{city(row.buyCity)} <Price value={row.buyPrice} locale={lang} /></td>
              <td class="p-2">{city(row.sellCity)} <Price value={row.sellPrice} locale={lang} /></td>
              <td class="p-2"><Price value={row.margin} locale={lang} /></td>
              <td class="p-2">{pct.format(row.marginPct)}&nbsp;%</td>
              <td class="p-2">
                <span class="flex flex-wrap items-center gap-2">
                  <Freshness label={ageLabel(row.buyDate)} stale={row.stale} />
                  <Freshness label={ageLabel(row.sellDate)} stale={row.stale} />
                  {#if row.stale}<Badge kind="stale" label={m.market_routes_stale()} />{/if}
                </span>
              </td>
            </tr>
          {/each}
        </Table>
      </div>
    {/if}
  {/if}
</main>
