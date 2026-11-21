<script lang="ts">
  import type { Snippet } from 'svelte';

  type Props = { head: Snippet; children: Snippet; caption?: string; class?: string };
  let { head, children, caption, class: extra = '' }: Props = $props();
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  class="max-h-[70vh] overflow-auto rounded-[2px] bg-iron focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember {extra}"
  tabindex="0"
  role="region"
  aria-label={caption}
>
  <table class="w-full border-collapse text-left text-sm tabular-nums">
    {#if caption}<caption class="sr-only">{caption}</caption>{/if}
    <thead class="sticky top-0 z-10 bg-iron text-gold">
      {@render head()}
    </thead>
    <tbody class="divide-y divide-parchment/10">
      {@render children()}
    </tbody>
  </table>
</div>
