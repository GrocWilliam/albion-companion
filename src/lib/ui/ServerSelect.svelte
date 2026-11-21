<script lang="ts">
  type Option = { value: string; label: string };
  type Props = { value: string; options: Option[]; label: string; onchange?: (value: string) => void };
  let { value, options, label, onchange }: Props = $props();
</script>

<select
  aria-label={label}
  data-testid="header-server-select"
  onchange={(event) => onchange?.(event.currentTarget.value)}
  class="min-h-11 rounded-[2px] border border-parchment/30 bg-ink px-2 text-parchment focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
>
  {#each options as option (option.value)}
    <option value={option.value} selected={option.value === value}>{option.label}</option>
  {/each}
</select>
