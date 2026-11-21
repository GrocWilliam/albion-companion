<script lang="ts">
  let { class: extra = '' }: { class?: string } = $props();
</script>

<svg class="h-4 w-full text-gold {extra}" viewBox="0 0 240 16" fill="none" aria-hidden="true" role="presentation">
  <path d="M0 8H100M140 8H240" stroke="currentColor" stroke-width="1" />
  <path d="M120 1 127 8 120 15 113 8Z" fill="currentColor" />
  <circle cx="105" cy="8" r="2" fill="currentColor" />
  <circle cx="135" cy="8" r="2" fill="currentColor" />
</svg>
