<script lang="ts">
  import Corner from './ornaments/Corner.svelte';
  // The build sheet, a parchment scroll: item power, stats grouped by theme, cost in one city.
  // Numbers come formatted and every label is a prop.
  type Props = {
    itemPower: string | null;
    groups: { label: string; rows: { label: string; value: string }[] }[];
    city: string;
    cities: { value: string; label: string }[];
    onCity: (city: string) => void;
    total: string;
    partial: boolean;
    items: { label: string; price: string | null; excluded: boolean }[];
    labels: {
      title: string;
      itemPower: string;
      noGear: string;
      stats: string;
      statsNote: string;
      statsEmpty: string;
      cost: string;
      city: string;
      total: string;
      partial: string;
      excluded: string;
      costEmpty: string;
    };
  };
  let { itemPower, groups, city, cities, onCity, total, partial, items, labels }: Props = $props();
</script>

<section
  aria-label={labels.title}
  class="relative flex flex-col gap-4 rounded-md border border-gold/40 bg-parchment p-4 text-ink shadow-[inset_0_0_24px_rgba(20,17,15,0.25)]"
>
  <Corner class="absolute top-0 left-0" />
  <Corner rotate={90} class="absolute top-0 right-0" />
  <Corner rotate={270} class="absolute bottom-0 left-0" />
  <Corner rotate={180} class="absolute right-0 bottom-0" />
  <h2 class="font-display text-xl">{labels.title}</h2>

  <label class="flex flex-col gap-1 text-sm">
    {labels.city}
    <select
      data-testid="build-city-select"
      name="city"
      class="min-h-11 w-fit rounded-[2px] bg-iron px-2 text-parchment focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
      value={city}
      onchange={(e) => onCity((e.currentTarget as HTMLSelectElement).value)}
    >
      {#each cities as c (c.value)}
        <option value={c.value} selected={c.value === city}>{c.label}</option>
      {/each}
    </select>
  </label>

  <div class="flex items-baseline gap-3">
    <span class="font-display">{labels.itemPower}</span>
    <span data-testid="build-ip" class="font-mono text-2xl tabular-nums">{itemPower ?? labels.noGear}</span>
  </div>

  <div class="flex flex-col gap-2">
    <h3 class="font-display text-lg">{labels.stats}</h3>
    <p class="text-sm italic">{labels.statsNote}</p>
    {#if groups.length === 0}
      <p>{labels.statsEmpty}</p>
    {/if}
    {#each groups as g (g.label)}
      <h4 class="mt-2 border-b border-ink/30 font-display">{g.label}</h4>
      <dl class="grid grid-cols-[1fr_auto] gap-x-4">
        {#each g.rows as r (r.label)}
          <div data-testid="build-stat-row" class="contents">
            <dt>{r.label}</dt>
            <dd class="text-right font-mono tabular-nums">{r.value}</dd>
          </div>
        {/each}
      </dl>
    {/each}
  </div>

  <div class="flex flex-col gap-2">
    <h3 class="font-display text-lg">{labels.cost}</h3>
    <p data-testid="build-cost" class="flex items-baseline gap-2">
      <span class="font-display">{labels.total}</span>
      <span class="font-mono text-xl tabular-nums">{total}</span>
    </p>
    {#if partial}
      <p data-testid="build-cost-partial" class="rounded-[2px] border border-dashed border-ink/60 px-2 py-1 text-sm">
        <span aria-hidden="true">⚠</span>
        {labels.partial}
      </p>
    {/if}
    {#if items.length === 0}
      <p>{labels.costEmpty}</p>
    {:else}
      <ul class="flex flex-col gap-1">
        {#each items as it, i (i)}
          <li
            data-testid="build-cost-item"
            class="flex flex-wrap items-baseline justify-between gap-2 {it.excluded
              ? 'line-through decoration-ink/50'
              : ''}"
          >
            <span>{it.label}</span>
            {#if it.excluded}
              <span data-testid="build-cost-excluded" class="rounded-[2px] border border-ink px-1 text-sm no-underline">
                {labels.excluded}
              </span>
            {:else}
              <span class="font-mono tabular-nums">{it.price}</span>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</section>
