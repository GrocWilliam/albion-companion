<script lang="ts">
  import '../app.css';
  import { onMount } from 'svelte';

  let { children } = $props();

  // Marks the hydrated page: acceptance tests wait for body[data-hydrated="true"] before they click or choose.
  onMount(() => {
    document.body.dataset.hydrated = 'true';
  });
</script>

{@render children()}
