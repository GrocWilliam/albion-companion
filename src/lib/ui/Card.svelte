<script lang="ts">
  import type { Snippet } from 'svelte';

  import Corner from './ornaments/Corner.svelte';

  type Props = { variant?: 'iron' | 'scroll'; class?: string; children: Snippet };
  let { variant = 'iron', class: extra = '', children }: Props = $props();
</script>

<div
  class="relative rounded-md p-4 {variant === 'scroll'
    ? 'border border-gold/40 bg-parchment text-ink'
    : 'border border-parchment/10 bg-iron text-parchment'} {extra}"
>
  {#if variant === 'scroll'}
    <Corner class="absolute top-0 left-0" />
    <Corner rotate={90} class="absolute top-0 right-0" />
    <Corner rotate={270} class="absolute bottom-0 left-0" />
    <Corner rotate={180} class="absolute right-0 bottom-0" />
  {/if}
  {@render children()}
</div>
