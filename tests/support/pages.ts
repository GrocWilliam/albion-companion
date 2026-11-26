// The 12 pages of docs/ui.md's page list on a seeded database: path without the `/<lang>` prefix and the
// data-testid each e2e test waits for.
import type { SeedResult } from './seed.ts';

export type PageEntry = { name: string; path: string; testid: string };

export function PAGES(seed: SeedResult): PageEntry[] {
  const [alpha, beta] = seed.buildSlugs;
  return [
    { name: 'home', path: '/', testid: 'home-card-armory' },
    { name: 'about', path: '/about', testid: 'about-sources' },
    { name: 'market', path: '/market?q=bag', testid: 'market-results' },
    { name: 'gold', path: '/market/gold', testid: 'market-gold-chart' },
    { name: 'routes', path: `/market/routes?kind=item&q=${seed.itemId}`, testid: 'routes-table' },
    { name: 'item', path: `/market/${seed.itemId}`, testid: 'market-price-table' },
    {
      name: 'craft',
      path: `/craft?item=${seed.craftItemId}&craftCity=Martlock&craft=${seed.intermediateId}`,
      testid: 'craft-result',
    },
    { name: 'ranking', path: `/craft/ranking?category=${seed.category}&craftCity=Martlock`, testid: 'ranking-table' },
    { name: 'builds', path: '/builds', testid: 'builds-new' },
    { name: 'editor', path: '/builds/new?pick=mainhand', testid: 'build-slot-search' },
    { name: 'saved build', path: `/builds/${alpha}`, testid: 'build-ip' },
    { name: 'compare', path: `/builds/compare?ids=${alpha},${beta}`, testid: 'compare-column' },
  ];
}
