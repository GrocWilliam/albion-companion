<!-- Original ornament, authored for this project and released as CC0. Decorative only. -->
<script lang="ts">
  type Props = { rotate?: 0 | 90 | 180 | 270; class?: string };
  let { rotate = 0, class: extra = '' }: Props = $props();
  const turn = { 0: '', 90: 'rotate-90', 180: 'rotate-180', 270: '-rotate-90' };
</script>

<svg
  xmlns="http://www.w3.org/2000/svg"
  class="pointer-events-none h-6 w-6 {turn[rotate]} {extra}"
  viewBox="0 0 24 24"
  fill="none"
  aria-hidden="true"
  focusable="false"
  role="presentation"
>
  <path d="M1 23V6C1 3 3 1 6 1H23" class="stroke-gold/70" stroke-width="1.5" />
  <path d="M5 23V10C5 7.5 7.5 5 10 5H23" class="stroke-gold/40" stroke-width="1" />
  <path d="M1 1 7 1 1 7Z" class="fill-gold" />
  <circle cx="11" cy="11" r="1.5" class="fill-gold" />
</svg>
