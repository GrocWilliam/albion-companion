<script lang="ts">
  import { m } from '$lib/paraglide/messages';
  import { EmptyState } from '$lib/ui';
</script>

<svelte:head>
  <title>{m.common_nav_forge()} · {m.common_app_name()}</title>
</svelte:head>

<main>
  <h1 class="font-display text-2xl text-gold">{m.common_nav_forge()}</h1>
  <EmptyState data-testid="craft-coming-soon" message={m.common_coming_soon()} />
</main>
