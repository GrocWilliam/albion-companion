<script lang="ts">
  type Props = { value: number; locale: string; unit?: string; class?: string };
  let { value, locale, unit, class: extra = '' }: Props = $props();
</script>

<span class="tabular-nums {extra}">
  {new Intl.NumberFormat(locale).format(value)}{#if unit}&nbsp;{unit}{/if}
</span>
