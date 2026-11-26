<script lang="ts">
  import Flourish from './ornaments/Flourish.svelte';
  let { class: extra = '' }: { class?: string } = $props();
</script>

<Flourish class={extra} />
