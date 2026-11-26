<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';
  import { linePath, niceTicks, scaleLinear, timeTicks } from './chart';

  type Point = { t: number; v: number | null; volume?: number | null };
  type Series = { id: string; label: string; color: string; points: Point[] };
  type Props = Omit<HTMLAttributes<HTMLElement>, 'children'> & {
    series: Series[];
    bars?: { t: number; v: number }[];
    formatX: (t: number) => string;
    formatY: (v: number) => string;
    /** Screen-reader caption of the chart and its table. */
    caption: string;
    /** Accessible name of the legend (its buttons toggle the series). */
    legendLabel: string;
    /** Name of the volume bars (legend-less; table column header). */
    volumeLabel?: string;
    /** Header of the table's time column. */
    timeHeader: string;
    formatVolume?: (v: number) => string;
    /** Axis tick labels; defaults to formatX. */
    formatTick?: (t: number) => string;
    /** Table with one row per point (time, series, value, volume) instead of one row per timestamp. */
    pointTable?: { seriesHeader: string; valueHeader: string; volumeHeader: string };
  };
  let {
    series,
    bars = [],
    formatX,
    formatY,
    caption,
    legendLabel,
    volumeLabel = '',
    timeHeader,
    formatVolume,
    formatTick,
    pointTable,
    hiddenSeries = $bindable({}),
    class: extra = '',
    ...rest
  }: Props & { hiddenSeries?: Record<string, boolean> } = $props();

  // Local view state: the hidden series (not in the URL).
  const visible = $derived(series.filter((s) => !hiddenSeries[s.id]));

  const W = 800;
  const H = 320;
  const M = { top: 12, right: 16, bottom: 28, left: 64 };
  const plotBottom = $derived(H - M.bottom);
  // Volume bars take the bottom quarter of the plot when present.
  const barTop = $derived(bars.length ? plotBottom - (plotBottom - M.top) / 4 : plotBottom);

  const allT = $derived([...series.flatMap((s) => s.points.map((p) => p.t)), ...bars.map((b) => b.t)]);
  const tMin = $derived(allT.length ? Math.min(...allT) : 0);
  const tMax = $derived(allT.length ? Math.max(...allT) : 0);
  const values = $derived(
    visible.flatMap((s) => s.points.map((p) => p.v)).filter((v): v is number => v !== null && Number.isFinite(v)),
  );
  const yTicks = $derived(values.length ? niceTicks(Math.min(...values), Math.max(...values), 5) : []);
  const yDomain = $derived<[number, number]>(yTicks.length ? [yTicks[0], yTicks[yTicks.length - 1]] : [0, 1]);
  const lineBottom = $derived(bars.length ? barTop - 8 : plotBottom);
  const x = $derived(scaleLinear([tMin, tMax], [M.left, W - M.right]));
  const y = $derived(scaleLinear(yDomain, [lineBottom, M.top]));
  const xTicks = $derived(timeTicks(tMin, tMax, 6));

  const barMax = $derived(Math.max(0, ...bars.map((b) => b.v)));
  const barY = $derived(scaleLinear([0, barMax || 1], [plotBottom, barTop]));
  const barWidth = $derived(Math.max(1, ((W - M.left - M.right) / Math.max(bars.length, 1)) * 0.7));

  const paths = $derived(
    visible.map((s) => ({
      id: s.id,
      color: s.color,
      d: linePath(s.points.map((p) => ({ x: x(p.t), y: p.v === null ? null : y(p.v) }))),
    })),
  );

  // Table fallback: one row per timestamp, a column per series (and the volume when present).
  const rows = $derived.by(() => {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- local to this derivation, never mutated after
    const byT = new Map<number, { values: (number | null)[]; volume: number | null }>();
    const row = (t: number) => {
      let r = byT.get(t);
      if (!r) byT.set(t, (r = { values: series.map(() => null), volume: null }));
      return r;
    };
    series.forEach((s, i) => s.points.forEach((p) => (row(p.t).values[i] = p.v)));
    bars.forEach((b) => (row(b.t).volume = b.v));
    return [...byT.entries()].sort((a, b) => a[0] - b[0]);
  });
  const pointRows = $derived(
    series
      .flatMap((s) => s.points.map((p) => ({ t: p.t, label: s.label, v: p.v, volume: p.volume ?? null })))
      .sort((a, b) => a.t - b.t || a.label.localeCompare(b.label)),
  );
  const fmtVolume = $derived(formatVolume ?? formatY);
  const fmtTick = $derived(formatTick ?? formatX);
</script>

<figure class="flex flex-col gap-3 {extra}" {...rest}>
  <svg viewBox="0 0 {W} {H}" class="h-auto w-full" role="img" aria-label={caption}>
    {#each yTicks as v (v)}
      <line x1={M.left} x2={W - M.right} y1={y(v)} y2={y(v)} class="stroke-parchment/10" />
      <text x={M.left - 8} y={y(v)} text-anchor="end" dominant-baseline="middle" class="fill-mist text-xs tabular-nums">
        {formatY(v)}
      </text>
    {/each}
    <line x1={M.left} x2={W - M.right} y1={plotBottom} y2={plotBottom} class="stroke-parchment/30" />
    {#each xTicks as t (t)}
      <line x1={x(t)} x2={x(t)} y1={plotBottom} y2={plotBottom + 4} class="stroke-parchment/30" />
      <text x={x(t)} y={plotBottom + 18} text-anchor="middle" class="fill-mist text-xs">{fmtTick(t)}</text>
    {/each}
    {#each bars as b (b.t)}
      <rect
        x={x(b.t) - barWidth / 2}
        y={barY(b.v)}
        width={barWidth}
        height={Math.max(0, plotBottom - barY(b.v))}
        class="fill-mist/40"
      />
    {/each}
    {#each paths as p (p.id)}
      <path d={p.d} fill="none" stroke={p.color} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
    {/each}
  </svg>

  <div role="group" aria-label={legendLabel} class="flex flex-wrap gap-2">
    {#each series as s (s.id)}
      <button
        type="button"
        aria-pressed={!hiddenSeries[s.id]}
        onclick={() => (hiddenSeries[s.id] = !hiddenSeries[s.id])}
        class="inline-flex min-h-11 items-center gap-2 rounded-[2px] border border-parchment/30 px-3 text-sm text-parchment focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember {hiddenSeries[
          s.id
        ]
          ? 'line-through opacity-60'
          : ''}"
      >
        <span class="inline-block h-1 w-4 rounded-sm" style:background-color={s.color} aria-hidden="true"></span>
        {s.label}
      </button>
    {/each}
  </div>

  <div class="sr-only">
    <table>
      <caption>{caption}</caption>
      {#if pointTable}
        <thead>
          <tr>
            <th scope="col">{timeHeader}</th>
            <th scope="col">{pointTable.seriesHeader}</th>
            <th scope="col">{pointTable.valueHeader}</th>
            <th scope="col">{pointTable.volumeHeader}</th>
          </tr>
        </thead>
        <tbody>
          {#each pointRows as r, i (i)}
            <tr>
              <th scope="row">{formatX(r.t)}</th>
              <td>{r.label}</td>
              <td>{r.v === null ? '' : formatY(r.v)}</td>
              <td>{r.volume === null ? '' : fmtVolume(r.volume)}</td>
            </tr>
          {/each}
        </tbody>
      {:else}
        <thead>
          <tr>
            <th scope="col">{timeHeader}</th>
            {#each series as s (s.id)}<th scope="col">{s.label}</th>{/each}
            {#if bars.length}<th scope="col">{volumeLabel}</th>{/if}
          </tr>
        </thead>
        <tbody>
          {#each rows as [t, r] (t)}
            <tr>
              <th scope="row">{formatX(t)}</th>
              {#each r.values as v, i (i)}<td>{v === null ? '' : formatY(v)}</td>{/each}
              {#if bars.length}<td>{r.volume === null ? '' : fmtVolume(r.volume)}</td>{/if}
            </tr>
          {/each}
        </tbody>
      {/if}
    </table>
  </div>
</figure>
