<script lang="ts">
  type Props = { kind: 'tier' | 'quality' | 'stale' | 'fresh'; label: string; class?: string };
  let { kind, label, class: extra = '' }: Props = $props();

  // Quality uses a distinct border style, not colour alone.
  const kinds = {
    tier: 'border border-gold bg-ink text-gold',
    quality: 'border-2 border-double border-parchment bg-iron text-parchment',
    stale: 'border border-dashed border-mist bg-iron text-mist opacity-80',
    fresh: 'border border-emerald bg-iron text-emerald',
  };
</script>

<span class="inline-flex items-center rounded-[2px] px-2 py-0.5 text-xs font-medium {kinds[kind]} {extra}">
  {label}
</span>
