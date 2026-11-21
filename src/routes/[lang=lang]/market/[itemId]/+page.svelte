<script lang="ts">
  import { m } from '$lib/paraglide/messages';
  import { addRecent } from '$lib/recent';
  import { Badge, Card, Divider, ItemSlot } from '$lib/ui';

  let { data, params } = $props();
  const item = $derived(data.item);

  const categoryLabels: Record<string, () => string> = {
    armors: m.glossary_category_armors,
    bags: m.glossary_category_bags,
    crafting: m.glossary_category_crafting,
    weapons: m.glossary_category_weapons,
  };
  const label = (id: string) => categoryLabels[id]?.() ?? id;

  $effect(() => addRecent(item.id));
</script>

<svelte:head>
  <title>{item.name} · {m.common_app_name()}</title>
</svelte:head>

<section class="flex flex-col gap-4 py-6">
  <div class="flex items-center gap-4">
    <span data-testid="item-icon"><ItemSlot src={item.icon} alt={item.name} size={96} /></span>
    <div class="flex flex-col gap-2">
      <h1 data-testid="item-name" class="font-display text-3xl text-gold">{item.name}</h1>
      <div class="flex flex-wrap items-center gap-2">
        <span data-testid="item-tier"><Badge kind="tier" label={m.market_item_tier({ tier: item.tier })} /></span>
        <span data-testid="item-enchantment">
          <Badge kind="quality" label={m.market_item_enchantment({ level: item.enchantment })} />
        </span>
        {#if item.category}
          <span data-testid="item-category" class="text-sm text-mist">{label(item.category)}</span>
        {/if}
      </div>
    </div>
  </div>
  <Divider />
  {#if item.recipes.length === 0}
    <p data-testid="item-no-recipe" class="text-parchment">{m.market_item_no_recipe()}</p>
  {:else}
    <h2 class="font-display text-xl text-gold">{m.market_item_recipe_title()}</h2>
    {#each item.recipes as recipe (recipe.variant)}
      <Card>
        <ul data-testid="item-recipe" class="flex flex-col gap-1">
          {#each recipe.resources as r (r.id)}
            <li data-testid="item-recipe-resource">
              {m.market_item_recipe_count({ count: r.count })}
              <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
              <a href="/{params.lang}/market/{r.id}" class="text-mist hover:text-gold">{r.name}</a>
            </li>
          {/each}
        </ul>
      </Card>
    {/each}
  {/if}
</section>
