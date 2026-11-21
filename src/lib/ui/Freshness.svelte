<script lang="ts">
  type Props = { label: string; stale?: boolean; class?: string };
  let { label, stale = false, class: extra = '' }: Props = $props();
</script>

<span class="inline-flex items-center gap-1 text-sm {stale ? 'text-mist opacity-70' : 'text-emerald'} {extra}">
  <svg class="size-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
    {#if stale}
      <circle cx="8" cy="8" r="6" stroke-dasharray="2 2" /><path d="M8 4.5V8l2.5 1.5" />
    {:else}
      <circle cx="8" cy="8" r="6" /><path d="m5 8 2 2 4-4" />
    {/if}
  </svg>
  {label}
</span>
