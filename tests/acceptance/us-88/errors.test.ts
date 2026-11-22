// #88: error states. NODB_URL runs with no reachable database; NOCONST_URL has an imported database whose game_constants
// is emptied (NOCONST_DB_URL).
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { clearConstants } from '../support/craft-api.ts';
import { hasTestId, fetchPage, openCraft, seedPageSetup, visibleText } from '../support/craft-page.ts';
import { connect, type Sql } from '../support/db.ts';
import { makeImport } from '../support/importer.ts';
import { hrefOf, textOf } from '../support/layout.ts';

let sql: Sql;
const need = (name: string) => {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set: the app did not start (see run.sh output)`);
  return v;
};

beforeAll(async () => {
  const url = need('NOCONST_DB_URL');
  sql = connect(url);
  const imp = await makeImport(url);
  if (imp.code !== 0) console.error(imp.stdout, imp.stderr);
  expect(imp.code).toBe(0);
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});

test('given no reachable database, GET /fr/craft is 200 with the item field, the label Objet and the French header and footer', async () => {
  const page = await fetchPage(need('NODB_URL'), '/fr/craft');
  expect(page.status).toBe(200);
  expect(hasTestId(page, 'craft-item-input')).toBe(true);
  expect(visibleText(page)).toMatch(/\bObjet\b/);
  expect(textOf(page, 'header-nav-armory')).toBe('Armurerie');
  expect(textOf(page, 'header-nav-market')).toBe('Routes marchandes');
  expect(textOf(page, 'footer-aodp-credit')).toContain('Données de marché : Albion Online Data Project');
  expect(hrefOf(page, 'footer-about-link')).toBe('/fr/about');
});

test('given no reachable database, a request with an item is still 200 with a craft-error and the form', async () => {
  const page = await openCraft('en', 'item=T4_BAG&craftCity=Martlock', need('NODB_URL'));
  expect(page.status).toBe(200);
  expect(hasTestId(page, 'craft-error')).toBe(true);
  expect(hasTestId(page, 'craft-item-input')).toBe(true);
});

test('given game_constants emptied, the page is 200 with craft-error and the form', async () => {
  await seedPageSetup(sql);
  await clearConstants(sql);
  const page = await openCraft('en', 'item=T4_BAG&craftCity=Martlock', need('NOCONST_URL'));
  expect(page.status).toBe(200);
  expect(hasTestId(page, 'craft-error')).toBe(true);
  expect(hasTestId(page, 'craft-result')).toBe(false);
  expect(hasTestId(page, 'craft-item-input')).toBe(true);
  expect(hasTestId(page, 'craft-city-select')).toBe(true);
});
