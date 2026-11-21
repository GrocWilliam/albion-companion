<script lang="ts">
  type Props = { src: string; alt: string; size?: number; class?: string };
  let { src, alt, size = 64, class: extra = '' }: Props = $props();
</script>

<span
  class="inline-flex items-center justify-center rounded-[2px] border-2 border-double border-gold/70 bg-ink p-1 shadow-inner {extra}"
  style:width="{size + 12}px"
  style:height="{size + 12}px"
>
  <img {src} {alt} width={size} height={size} loading="lazy" class="object-contain" />
</span>
