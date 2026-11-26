<script lang="ts">
  // A rune-framed socket of the Armory rack. A link (href) opens the slot search; without href it is disabled.
  type Props = {
    testid: string;
    label: string;
    itemName: string | null;
    icon: string | null;
    emptyText: string;
    href: string | null;
    active?: boolean;
  };
  let { testid, label, itemName, icon, emptyText, href, active = false }: Props = $props();
  const frame =
    'min-w-0 flex-1 flex min-h-11 items-center gap-3 rounded-md border-2 border-double p-2 text-parchment transition-shadow motion-reduce:transition-none';
</script>

{#snippet body()}
  <span
    class="flex size-10 shrink-0 items-center justify-center rounded-[2px] border-2 border-double border-gold/70 bg-ink"
  >
    {#if icon}
      <img src={icon} alt="" width="32" height="32" loading="lazy" class="object-contain" />
    {:else}
      <svg class="size-6 text-gold/80" viewBox="0 0 32 32" fill="none" stroke="currentColor" aria-hidden="true">
        <path d="M16 3 28 16 16 29 4 16Z" />
        <path d="M16 10V22M10 16H22" />
      </svg>
    {/if}
  </span>
  <span class="flex min-w-0 flex-col">
    <span class="text-sm text-mist">{label}</span>
    <span class="truncate {itemName ? 'text-parchment' : 'text-mist italic'}">{itemName ?? emptyText}</span>
  </span>
{/snippet}

{#if href}
  <!-- eslint-disable svelte/no-navigation-without-resolve -- locale-prefixed path built by the page -->
  <a
    data-testid={testid}
    {href}
    aria-current={active ? 'true' : undefined}
    class="{frame} {active
      ? 'border-ember'
      : 'border-gold/50'} bg-iron hover:shadow-[0_0_12px_var(--color-ember)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
  >
    {@render body()}
  </a>
  <!-- eslint-enable svelte/no-navigation-without-resolve -->
{:else}
  <div data-testid={testid} aria-disabled="true" class="{frame} border-dashed border-parchment/20 bg-ink opacity-70">
    {@render body()}
  </div>
{/if}
