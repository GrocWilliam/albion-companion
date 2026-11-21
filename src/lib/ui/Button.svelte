<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';

  type Props = HTMLButtonAttributes & { variant?: 'primary' | 'secondary' | 'ghost'; children: Snippet };
  let { variant = 'primary', children, class: extra = '', ...rest }: Props = $props();

  const variants = {
    primary: 'bg-gold text-ink hover:shadow-[0_0_12px_var(--color-ember)]',
    secondary: 'bg-iron text-parchment hover:shadow-[0_0_12px_var(--color-ember)]',
    ghost: 'bg-transparent text-mist hover:text-parchment',
  };
</script>

<button
  class="inline-flex min-h-11 items-center justify-center gap-2 rounded-[2px] px-4 font-medium transition-shadow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember disabled:opacity-50 motion-reduce:transition-none {variants[
    variant
  ]} {extra}"
  {...rest}
>
  {@render children()}
</button>
