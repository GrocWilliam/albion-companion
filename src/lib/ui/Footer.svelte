<script lang="ts">
  type Props = { credit: string; disclaimer: string; aboutHref: string; aboutLabel: string };
  let { credit, disclaimer, aboutHref, aboutLabel }: Props = $props();
</script>

<footer class="border-t border-gold/30 bg-iron text-sm text-mist">
  <div class="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-4 md:flex-row md:items-center md:gap-6">
    <p data-testid="footer-aodp-credit">{credit}</p>
    <p data-testid="footer-disclaimer">{disclaimer}</p>
    <!-- eslint-disable svelte/no-navigation-without-resolve -- locale-prefixed path, no base path -->
    <a
      href={aboutHref}
      data-testid="footer-about-link"
      class="inline-flex min-h-11 items-center rounded-[2px] underline hover:text-parchment focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember md:ml-auto"
    >
      {aboutLabel}
    </a>
  </div>
</footer>
