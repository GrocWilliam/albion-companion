<script lang="ts">
  import type { Snippet } from 'svelte';

  type NavItem = { href: string; label: string; testid: string };
  type Props = { homeHref: string; logo: string; nav: NavItem[]; navLabel: string; children?: Snippet };
  let { homeHref, logo, nav, navLabel, children }: Props = $props();

  const link =
    'inline-flex min-h-11 items-center rounded-[2px] px-3 text-parchment hover:text-gold hover:shadow-[0_0_12px_var(--color-ember)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember motion-reduce:transition-none';
</script>

<header class="border-b border-gold/30 bg-iron">
  <div class="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
    <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- locale-prefixed path, no base path -->
    <a href={homeHref} data-testid="header-logo" class="{link} font-display text-xl text-gold">{logo}</a>
    <nav aria-label={navLabel} class="flex flex-wrap items-center gap-1">
      {#each nav as item (item.testid)}
        <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- locale-prefixed path, no base path -->
        <a href={item.href} data-testid={item.testid} class={link}>{item.label}</a>
      {/each}
    </nav>
    <div class="ml-auto flex items-center gap-3">
      {@render children?.()}
    </div>
  </div>
</header>
