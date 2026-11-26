<script lang="ts">
  import { m } from '$lib/paraglide/messages';
  import { EmptyState, PageHeading } from '$lib/ui';

  let { data, params } = $props();
  const lang = $derived(params.lang === 'fr' ? 'fr' : 'en');
  const nf = $derived(new Intl.NumberFormat(lang));
  const signed = $derived(new Intl.NumberFormat(lang, { signDisplay: 'exceptZero' }));
  const pctf = $derived(
    new Intl.NumberFormat(lang, {
      style: 'percent',
      signDisplay: 'exceptZero',
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }),
  );
  const fmtPct = (p: number | null) => (p === null ? '—' : pctf.format(p / 100));
</script>

<svelte:head>
  <title>{m.builds_compare_title()} · {m.common_app_name()}</title>
</svelte:head>

<main class="flex flex-col gap-4">
  <PageHeading title={m.builds_compare_title()} />
  {#if data.error === 'database_error'}
    <div role="alert" data-testid="builds-error" class="rounded-[2px] border border-crimson bg-iron p-4 text-crimson">
      <p class="font-display">{m.builds_error_title()}</p>
      <p>{m.builds_error_database_error()}</p>
    </div>
  {:else if data.error === 'empty'}
    <EmptyState data-testid="compare-empty" message={m.builds_compare_empty()}>
      <!-- eslint-disable svelte/no-navigation-without-resolve -- locale-prefixed link, no base path -->
      <a
        href="/{lang}/builds"
        class="text-mist underline hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
      >
        {m.builds_compare_empty_link()}
      </a>
      <!-- eslint-enable svelte/no-navigation-without-resolve -->
    </EmptyState>
  {:else if data.error}
    <div role="alert" data-testid="compare-error" class="rounded-[2px] border border-crimson bg-iron p-4 text-crimson">
      {data.error === 'count' ? m.builds_compare_count() : m.builds_compare_not_found()}
    </div>
  {:else}
    <div class="overflow-x-auto">
      <table class="w-full border-collapse text-left">
        <thead>
          <tr>
            <th scope="col" class="p-2"><span class="sr-only">{m.builds_compare_stat()}</span></th>
            {#each data.columns as col, i (col.slug)}
              <th scope="col" data-testid="compare-column" class="p-2 align-top">
                <!-- eslint-disable svelte/no-navigation-without-resolve -- locale-prefixed link, no base path -->
                <a
                  href="/{lang}/builds/{col.slug}"
                  class="font-display text-gold underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
                >
                  {col.name}
                </a>
                <!-- eslint-enable svelte/no-navigation-without-resolve -->
                {#if i === data.ref}
                  <span class="ml-1 rounded-[2px] border border-gold px-1 text-sm text-gold">
                    {m.builds_compare_reference()}
                  </span>
                {/if}
              </th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each data.rows as row (row.key)}
            <tr data-testid="compare-row" class="border-t border-parchment/10">
              <th scope="row" class="p-2 font-normal text-mist">
                {row.label ?? m.builds_ip_label()}
                {#if row.themeLabel}<span class="text-xs">({row.themeLabel})</span>{/if}
              </th>
              {#each row.values as v, i (i)}
                {@const best = row.best.includes(i)}
                {@const diff = row.diffs[i]}
                <td class="p-2 align-top">
                  <div
                    class="inline-flex flex-col rounded-[2px] border px-2 py-1 {best
                      ? 'border-gold'
                      : 'border-transparent'}"
                  >
                    <span class="font-mono text-parchment">
                      {v === null ? '—' : nf.format(v)}
                      {#if best}
                        <span
                          data-testid="compare-best"
                          class="ml-1 inline-flex rounded-[2px] border border-gold px-1 text-gold"
                          title={m.builds_compare_best()}
                        >
                          <svg aria-hidden="true" viewBox="0 0 16 16" class="inline h-4 w-4 fill-current">
                            <path d="M8 1l2 4.5 5 .5-3.7 3.3L12.4 14 8 11.4 3.6 14l1.1-4.7L1 6l5-.5z" />
                          </svg>
                          <span class="sr-only">{m.builds_compare_best()}</span>
                        </span>
                      {/if}
                    </span>
                    {#if diff}
                      <span data-testid="compare-diff" class="font-mono text-sm text-mist">
                        {signed.format(diff.abs)} · {fmtPct(diff.pct)}
                      </span>
                    {/if}
                  </div>
                </td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</main>
