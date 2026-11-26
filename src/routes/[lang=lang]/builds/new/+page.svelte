<script lang="ts">
  import { tick } from 'svelte';
  import { goto } from '$app/navigation';
  import { m } from '$lib/paraglide/messages';
  import { statLabel, themeLabel } from '$lib/buildLabels';
  import {
    editorEntries,
    editorHref,
    withCity,
    withItem,
    withPick,
    withQuality,
    type EditorState,
  } from '$lib/buildEditorUrl';
  import { SLOTS, type Slot } from '$lib/calc/buildFields';
  import { BuildSheet, BuildSlot, PageHeading, SlotSearch } from '$lib/ui';

  let { data, params, form } = $props();
  let typedName = $derived(data.state.name);
  const lang = $derived(params.lang === 'fr' ? 'fr' : 'en');
  const nf = $derived(new Intl.NumberFormat(lang));
  const state: EditorState = $derived(data.state);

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
  const qualities: [number, () => string][] = [
    [1, m.builds_quality_1],
    [2, m.builds_quality_2],
    [3, m.builds_quality_3],
    [4, m.builds_quality_4],
    [5, m.builds_quality_5],
  ];
  const errorTexts: Record<string, () => string> = { database_error: m.builds_error_database_error };
  const saveErrors: Record<string, () => string> = {
    invalid_body: m.builds_save_error_invalid_body,
    rate_limited: m.builds_save_error_rate_limited,
    unknown_item: m.builds_save_error_unknown_item,
    slot_mismatch: m.builds_save_error_slot_mismatch,
    two_handed_conflict: m.builds_save_error_two_handed_conflict,
    database_error: m.builds_error_database_error,
  };
  const saveQuery = $derived(
    editorEntries({ ...state, name: '' })
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v).replace(/%3A/g, ':')}`)
      .join('&'),
  );

  const nameOf = (id: string) => data.names[id] ?? id;
  const icon = (id: string) => `https://render.albiononline.com/v1/item/${encodeURIComponent(id)}.png`;
  const offhandDisabled = $derived(data.twoHandedMain);

  // eslint-disable-next-line svelte/no-navigation-without-resolve -- locale-prefixed path, no base path
  const go = (s: EditorState) => void goto(editorHref(lang, s), { keepFocus: true, noScroll: true });

  async function closeSearch() {
    const slot = state.pick;
    // eslint-disable-next-line svelte/no-navigation-without-resolve -- locale-prefixed path, no base path
    await goto(editorHref(lang, withPick(state, null)), { keepFocus: true, noScroll: true });
    await tick();
    if (slot) document.querySelector<HTMLElement>(`[data-testid="build-slot-${slot}"]`)?.focus();
  }

  const action = $derived(`/${lang}/builds/new`);
  const closedState = $derived(withPick(state, null));
  const searchHidden = $derived(editorEntries({ ...state, pq: '', ptier: null, pench: null }));
  const nameHidden = $derived(editorEntries({ ...state, name: '' }));

  const results = $derived(
    state.pick === null
      ? []
      : data.results.map((r) => ({
          href: editorHref(lang, withItem(state, state.pick!, r.id, r.twoHanded)),
          name: r.name,
          icon: r.icon,
          tier: m.builds_tier({ tier: r.tier }),
          enchantment: r.enchantment > 0 ? m.builds_enchantment({ level: r.enchantment }) : null,
        })),
  );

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

  const field =
    'min-h-11 rounded-[2px] border border-parchment/30 bg-iron px-2 text-parchment focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember';
</script>

<svelte:head>
  <title>{m.builds_editor_title()} · {m.common_app_name()}</title>
</svelte:head>

<main class="flex flex-col gap-4">
  <PageHeading title={m.builds_editor_title()} />

  <div class="flex flex-wrap items-end gap-3">
    <form method="GET" {action} class="flex flex-wrap items-end gap-3">
      {#each nameHidden as [k, v], i (i)}
        <input type="hidden" name={k} value={v} />
      {/each}
      <label class="flex flex-col gap-1 text-sm text-mist">
        {m.builds_name_label()}
        <input data-testid="build-name-input" name="name" bind:value={typedName} maxlength="60" class={field} />
      </label>
      <button
        type="submit"
        class="min-h-11 rounded-[2px] border border-parchment/30 bg-iron px-4 text-parchment hover:shadow-[0_0_12px_var(--color-ember)] focus-visible:outline-2 focus-visible:outline-ember"
      >
        {m.builds_name_apply()}
      </button>
    </form>

    <form
      method="POST"
      action="?/save{saveQuery ? '&' + saveQuery : ''}"
      data-testid="build-save"
      class="flex flex-wrap items-center gap-3"
    >
      <input type="hidden" name="name" value={typedName} />
      <button
        type="submit"
        class="min-h-11 rounded-[2px] bg-gold px-4 font-medium text-ink hover:shadow-[0_0_12px_var(--color-ember)] focus-visible:outline-2 focus-visible:outline-ember"
      >
        {m.builds_save_submit()}
      </button>
      {#if form?.code}
        <p role="alert" data-testid="build-save-error" class="text-crimson">
          {saveErrors[form.code]?.() ?? form.code}
        </p>
      {/if}
    </form>
  </div>

  {#if data.error}
    <div role="alert" data-testid="builds-error" class="rounded-[2px] border border-crimson bg-iron p-4 text-crimson">
      <p class="font-display">{m.builds_error_title()}</p>
      <p>{errorTexts[data.error]?.() ?? data.error}</p>
    </div>
  {/if}

  <div class="flex flex-col gap-4">
    <section
      aria-label={m.builds_slots_title()}
      class="flex flex-col gap-3 rounded-md border border-parchment/10 bg-ink p-3"
    >
      <h2 class="font-display text-xl text-gold">{m.builds_slots_title()}</h2>
      <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {#each SLOTS as slot (slot)}
          {@const filled = state.slots[slot]}
          {@const disabled = slot === 'offhand' && offhandDisabled}
          <li class="flex flex-col gap-1">
            <div class="flex items-start gap-2">
              <BuildSlot
                testid="build-slot-{slot}"
                label={slotLabels[slot]()}
                itemName={filled ? nameOf(filled.itemId) : null}
                icon={filled ? icon(filled.itemId) : null}
                emptyText={m.builds_slot_empty()}
                href={disabled ? null : editorHref(lang, withPick(state, slot))}
                active={state.pick === slot}
              />
              {#if filled}
                <label class="shrink-0">
                  <span class="sr-only">{m.builds_quality_label()}</span>
                  <select
                    data-testid="build-quality-select"
                    class={field}
                    value={String(filled.quality)}
                    onchange={(e) => go(withQuality(state, slot, Number((e.currentTarget as HTMLSelectElement).value)))}
                  >
                    {#each qualities as [q, text] (q)}
                      <option value={String(q)} selected={q === filled.quality}>{text()}</option>
                    {/each}
                  </select>
                </label>
              {/if}
            </div>
            {#if disabled}
              <p data-testid="build-offhand-note" class="text-sm text-mist">{m.builds_offhand_disabled()}</p>
            {/if}
          </li>
        {/each}
      </ul>
    </section>

    <div class="flex flex-col gap-4">
      {#if state.pick && !data.error}
        <SlotSearch
          title={m.builds_search_title({ slot: slotLabels[state.pick]() })}
          {action}
          hidden={searchHidden}
          q={state.pq}
          tier={state.ptier}
          enchantment={state.pench}
          {results}
          closeHref={editorHref(lang, closedState)}
          onClose={closeSearch}
          labels={{
            text: m.builds_search_text(),
            tier: m.builds_search_tier(),
            enchantment: m.builds_search_enchantment(),
            any: m.builds_search_any(),
            submit: m.builds_search_submit(),
            empty: m.builds_search_empty(),
            close: m.builds_search_close(),
          }}
        />
      {/if}

      {#if data.sheet}
        <BuildSheet
          itemPower={data.sheet.itemPower === null ? null : nf.format(data.sheet.itemPower)}
          {groups}
          city={state.city}
          cities={data.cities.map((c) => ({ value: c, label: c }))}
          onCity={(c) => go(withCity(state, c))}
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
  </div>
</main>
