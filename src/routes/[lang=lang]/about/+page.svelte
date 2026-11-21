<script lang="ts">
  import { m } from '$lib/paraglide/messages';
  import { Card, Divider } from '$lib/ui';

  let { data } = $props();

  // URLs are code, not UI text; names and descriptions are messages.
  const sources = $derived([
    {
      href: 'https://www.albion-online-data.com',
      name: m.common_about_source_aodp_name(),
      description: m.common_about_source_aodp_description(),
    },
    {
      href: 'https://github.com/ao-data/ao-bin-dumps',
      name: m.common_about_source_dumps_name(),
      description: m.common_about_source_dumps_description(),
    },
    {
      href: 'https://render.albiononline.com',
      name: m.common_about_source_render_name(),
      description: m.common_about_source_render_description(),
    },
  ]);
</script>

<svelte:head>
  <title>{m.common_about_title()} · {m.common_app_name()}</title>
</svelte:head>

<main class="flex flex-col gap-6">
  <h1 class="font-display text-2xl text-gold">{m.common_about_title()}</h1>

  <Card variant="scroll">
    <section data-testid="about-sources" class="flex flex-col gap-4">
      <h2 class="font-display text-xl">{m.common_about_sources_title()}</h2>
      <ul class="flex flex-col gap-4">
        {#each sources as source (source.href)}
          <li class="flex flex-col gap-1">
            <!-- eslint-disable svelte/no-navigation-without-resolve -- external URLs, no base path -->
            <a
              href={source.href}
              class="inline-flex min-h-11 items-center font-semibold text-ink underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
            >
              {source.name}
            </a>
            <p>{source.description}</p>
          </li>
        {/each}
      </ul>
    </section>
  </Card>

  <Divider />

  <Card>
    <div class="flex flex-col gap-2 text-sm">
      <p data-testid="about-aodp-credit">{m.common_footer_credit()}</p>
      <p data-testid="about-disclaimer">{m.common_footer_disclaimer()}</p>
      <p data-testid="about-constants-version">
        {#if data.constantsVersion}
          {m.common_about_constants_version({ date: data.constantsVersion })}
        {:else}
          {m.common_about_constants_none()}
        {/if}
      </p>
    </div>
  </Card>
</main>
