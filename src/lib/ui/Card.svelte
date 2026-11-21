<script lang="ts">
  import type { Snippet } from 'svelte';

  type Props = { variant?: 'iron' | 'scroll'; class?: string; children: Snippet };
  let { variant = 'iron', class: extra = '', children }: Props = $props();
</script>

<div
  class="rounded-md p-4 {variant === 'scroll'
    ? 'border border-gold/40 bg-parchment text-ink'
    : 'border border-parchment/10 bg-iron text-parchment'} {extra}"
>
  {@render children()}
</div>
