<script lang="ts">
  import type { Snippet } from 'svelte';
  import Flourish from './ornaments/Flourish.svelte';
  import Corner from './ornaments/Corner.svelte';

  type Props = { title: string; subtitle?: Snippet; testid?: string };
  let { title, subtitle, testid }: Props = $props();
</script>

<header class="relative flex flex-col gap-2 px-8 py-3">
  <Corner class="absolute top-0 left-0" />
  <Corner rotate={90} class="absolute top-0 right-0" />
  <Corner rotate={270} class="absolute bottom-0 left-0" />
  <Corner rotate={180} class="absolute right-0 bottom-0" />
  <h1 data-testid={testid} class="font-display text-3xl text-gold">{title}</h1>
  <Flourish />
  {#if subtitle}
    <div class="text-parchment">{@render subtitle()}</div>
  {/if}
</header>
