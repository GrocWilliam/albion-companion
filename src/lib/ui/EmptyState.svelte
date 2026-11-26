<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';

  type Props = HTMLAttributes<HTMLDivElement> & { message: string; children?: Snippet };
  let { message, children, class: extra = '', ...rest }: Props = $props();
</script>

<div class="flex flex-col items-center gap-3 p-8 text-center text-mist {extra}" {...rest}>
  <svg
    class="size-12 text-gold"
    viewBox="0 0 48 48"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    aria-hidden="true"
  >
    <path d="M24 4 40 12V28C40 36 32 42 24 44 16 42 8 36 8 28V12Z" />
    <path d="M17 24H31M24 17V31" />
  </svg>
  <p>{message}</p>
  {@render children?.()}
</div>
