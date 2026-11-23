<script lang="ts">
  import { goto } from '$app/navigation';
  import { onMount } from 'svelte';
  import { m } from '$lib/paraglide/messages';
  import { statLabel, themeLabel } from '$lib/buildLabels';
  import { editorHref } from '$lib/buildEditorUrl';
  import { SLOTS, type Slot } from '$lib/calc/buildFields';
  import { addSavedBuild } from '$lib/savedBuilds';
  import { BuildSheet, BuildSlot } from '$lib/ui';

  let { data, params } = $props();
  const lang = $derived(params.lang === 'fr' ? 'fr' : 'en');
  const nf = $derived(new Intl.NumberFormat(lang));

  const slotLabels: Record<Slot, () => string> = {
    mainhand: m.builds_slot_mainhand,
    offhand: m.builds_slot_offhand,
    head: m.builds_slot_head,
    armor: m.builds_slot_armor,
    shoes: m.builds_slot_shoes,
    cape: m.builds_slot_cape,
    bag: m.builds_slot_bag,
    mount: m.builds_slot_mount,
    food: m.builds_slot_food,
    potion: m.builds_slot_potion,
  };
  const qualityNames: Record<number, () => string> = {
    1: m.builds_quality_1,
    2: m.builds_quality_2,
    3: m.builds_quality_3,
    4: m.builds_quality_4,
    5: m.builds_quality_5,
  };
  const nameOf = (id: string) => data.names[id] ?? id;
  const icon = (id: string) => `https://render.albiononline.com/v1/item/${encodeURIComponent(id)}.png`;
  const shareUrl = $derived(`${data.origin}/${lang}/builds/${data.slug}`);
  const editHref = $derived(
    data.build
      ? editorHref(lang, {
          name: data.build.name,
          slots: data.build.slots,
          city: data.city,
          pick: null,
          pq: '',
          ptier: null,
          pench: null,
        })
      : '',
  );

  const go = (city: string) => {
    const href = `/${lang}/builds/${data.slug}?city=${encodeURIComponent(city)}`;
    // eslint-disable-next-line svelte/no-navigation-without-resolve -- locale-prefixed path, no base path
    void goto(href, { keepFocus: true, noScroll: true });
  };

  onMount(() => {
    if (!data.saved || !data.build) return;
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    addSavedBuild({ slug: data.slug, name: data.build.name });
  });

  const groups = $derived.by(() => {
    const out: { label: string; rows: { label: string; value: string }[] }[] = [];
    let theme = '';
    for (const s of data.sheet?.stats ?? []) {
      if (s.theme !== theme) {
        theme = s.theme;
        out.push({ label: themeLabel(s.theme, lang), rows: [] });
      }
      out.at(-1)!.rows.push({ label: statLabel(s.key, lang), value: nf.format(s.value) });
    }
    return out;
  });
  const costItems = $derived(
    (data.sheet?.cost.items ?? []).map((i) => ({
      label: `${slotLabels[i.slot as Slot]()} · ${nameOf(i.itemId)}`,
      price: i.price === null ? null : nf.format(i.price),
      excluded: i.excluded,
    })),
  );
</script>

<svelte:head>
  <title>{data.build?.name ?? m.builds_saved_page_title()} · {m.common_app_name()}</title>
</svelte:head>

<main class="flex flex-col gap-4">
  {#if data.error}
    <div role="alert" data-testid="builds-error" class="rounded-[2px] border border-crimson bg-iron p-4 text-crimson">
      <p class="font-display">{m.builds_error_title()}</p>
      <p>{m.builds_error_database_error()}</p>
    </div>
  {:else if data.build}
    <h1 data-testid="build-name" class="font-display text-2xl text-gold">{data.build.name}</h1>

    <p class="flex flex-wrap items-baseline gap-2 text-sm text-mist">
      {m.builds_share_label()}
      <span data-testid="build-share-link" class="font-mono text-parchment break-all">{shareUrl}</span>
    </p>
    <!-- eslint-disable svelte/no-navigation-without-resolve -- locale-prefixed link, no base path -->
    <a
      data-testid="build-edit-link"
      href={editHref}
      class="inline-flex min-h-11 w-fit items-center rounded-[2px] border border-parchment/30 bg-iron px-4 text-parchment hover:shadow-[0_0_12px_var(--color-ember)] focus-visible:outline-2 focus-visible:outline-ember"
    >
      {m.builds_edit_link()}
    </a>
    <!-- eslint-enable svelte/no-navigation-without-resolve -->

    <div class="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section
        aria-label={m.builds_slots_title()}
        class="flex flex-col gap-3 rounded-md border border-parchment/10 bg-ink p-3"
      >
        <h2 class="font-display text-xl text-gold">{m.builds_slots_title()}</h2>
        <ul class="grid gap-3 sm:grid-cols-2">
          {#each SLOTS as slot (slot)}
            {@const filled = data.build.slots[slot]}
            <li>
              <BuildSlot
                testid="build-slot-{slot}"
                label={slotLabels[slot]()}
                itemName={filled
                  ? `${nameOf(filled.itemId)} · ${m.builds_quality_value({ quality: qualityNames[filled.quality]?.() ?? '', level: filled.quality })}`
                  : null}
                icon={filled ? icon(filled.itemId) : null}
                emptyText={m.builds_slot_empty()}
                href={null}
              />
            </li>
          {/each}
        </ul>
      </section>

      {#if data.sheet}
        <BuildSheet
          itemPower={data.sheet.itemPower === null ? null : nf.format(data.sheet.itemPower)}
          {groups}
          city={data.city}
          cities={data.cities.map((c) => ({ value: c, label: c }))}
          onCity={go}
          total={nf.format(data.sheet.cost.total)}
          partial={data.sheet.cost.partial}
          items={costItems}
          labels={{
            title: m.builds_sheet_title(),
            itemPower: m.builds_ip_label(),
            noGear: m.builds_ip_none(),
            stats: m.builds_stats_title(),
            statsNote: m.builds_stats_note(),
            statsEmpty: m.builds_stats_empty(),
            cost: m.builds_cost_title(),
            city: m.builds_city_label(),
            total: m.builds_cost_total(),
            partial: m.builds_cost_partial(),
            excluded: m.builds_cost_excluded(),
            costEmpty: m.builds_cost_empty(),
          }}
        />
      {/if}
    </div>
  {/if}
</main>
