<script lang="ts">
  type Props = { href: string; label: string; title: string; onclick?: (event: MouseEvent) => void };
  let { href, label, title, onclick }: Props = $props();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- locale-prefixed path, no base path -->
<a
  {href}
  {title}
  hreflang={label.toLowerCase()}
  data-testid="header-lang-switch"
  data-sveltekit-reload
  {onclick}
  class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[2px] border border-parchment/30 px-3 font-medium text-parchment hover:shadow-[0_0_12px_var(--color-ember)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember motion-reduce:transition-none"
>
  {label}
</a>
