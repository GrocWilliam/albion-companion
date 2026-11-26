<script lang="ts">
  // The Armory slot search: a GET form (name, tier, enchantment) and its results as links. Labels are props.
  import EmptyState from './EmptyState.svelte';

  type Result = { href: string; name: string; icon: string; tier: string; enchantment: string | null };
  type Props = {
    title: string;
    action: string;
    hidden: [string, string][];
    q: string;
    tier: number | null;
    enchantment: number | null;
    results: Result[];
    closeHref: string;
    onClose: () => void;
    labels: {
      text: string;
      tier: string;
      enchantment: string;
      any: string;
      submit: string;
      empty: string;
      close: string;
    };
  };
  let { title, action, hidden, q, tier, enchantment, results, closeHref, onClose, labels }: Props = $props();

  const field =
    'min-h-11 rounded-[2px] border border-parchment/30 bg-ink px-2 text-parchment focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember';
  const label = 'flex flex-col gap-1 text-sm text-mist';

  let input: HTMLInputElement | undefined;
  // Opening the search puts the focus in its text field.
  $effect(() => {
    input?.focus();
  });

  function onKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    onClose();
  }

  // Empty fields are left out of the URL: disabled controls are not submitted.
  function omitEmpty(event: SubmitEvent) {
    const form = event.currentTarget as HTMLFormElement;
    const skip = [...form.elements].filter(
      (el): el is HTMLInputElement | HTMLSelectElement =>
        (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) && el.name !== '' && el.value === '',
    );
    for (const el of skip) el.disabled = true;
    setTimeout(() => {
      for (const el of skip) el.disabled = false;
    });
  }
</script>

<!-- Escape closes the popup from any control inside -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<section
  data-testid="build-slot-search"
  role="search"
  onkeydown={onKeydown}
  class="flex flex-col gap-3 rounded-md border border-gold/40 bg-iron p-4"
>
  <div class="flex items-center justify-between gap-2">
    <h2 class="font-display text-xl text-gold">{title}</h2>
    <!-- eslint-disable svelte/no-navigation-without-resolve -- locale-prefixed path built by the page -->
    <a
      href={closeHref}
      class="inline-flex min-h-11 items-center text-mist underline hover:text-gold focus-visible:outline-2 focus-visible:outline-ember"
    >
      {labels.close}
    </a>
  </div>
  <form method="GET" {action} onsubmit={omitEmpty} class="flex flex-wrap items-end gap-3">
    {#each hidden as [k, v], i (i)}
      <input type="hidden" name={k} value={v} />
    {/each}
    <label class={label}>
      {labels.text}
      <input bind:this={input} type="search" name="pq" value={q} maxlength="100" class={field} />
    </label>
    <label class={label}>
      {labels.tier}
      <select name="ptier" class={field}>
        <option value="" selected={tier === null}>{labels.any}</option>
        {#each [1, 2, 3, 4, 5, 6, 7, 8] as t (t)}
          <option value={String(t)} selected={tier === t}>{t}</option>
        {/each}
      </select>
    </label>
    <label class={label}>
      {labels.enchantment}
      <select name="pench" class={field}>
        <option value="" selected={enchantment === null}>{labels.any}</option>
        {#each [0, 1, 2, 3, 4] as e (e)}
          <option value={String(e)} selected={enchantment === e}>{e}</option>
        {/each}
      </select>
    </label>
    <button
      type="submit"
      class="min-h-11 rounded-[2px] bg-gold px-4 font-medium text-ink hover:shadow-[0_0_12px_var(--color-ember)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
    >
      {labels.submit}
    </button>
  </form>
  {#if results.length === 0}
    <EmptyState data-testid="build-search-empty" message={labels.empty} />
  {:else}
    <ul class="grid gap-2 sm:grid-cols-2">
      {#each results as r (r.href)}
        <li>
          <a
            data-testid="build-search-result"
            href={r.href}
            class="flex min-h-11 items-center gap-3 rounded-[2px] border border-parchment/10 p-2 text-parchment hover:shadow-[0_0_12px_var(--color-ember)] focus-visible:outline-2 focus-visible:outline-ember"
          >
            <img src={r.icon} alt="" width="40" height="40" loading="lazy" />
            <span class="flex-1">{r.name}</span>
            <span class="text-sm text-mist">{r.tier}{r.enchantment ?? ''}</span>
          </a>
        </li>
      {/each}
    </ul>
  {/if}
  <!-- eslint-enable svelte/no-navigation-without-resolve -->
</section>
