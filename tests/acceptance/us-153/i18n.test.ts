// #153: the catalogs have the same keys and carry the new messages.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../support/repo.ts';

const cat = (l: string) => JSON.parse(readFileSync(join(ROOT, 'messages', `${l}.json`), 'utf8')) as Record<string, string>;

test('bun scripts/check-i18n.ts exits 0', async () => {
  const proc = Bun.spawn(['bun', 'scripts/check-i18n.ts'], { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' });
  const [out, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  expect(await proc.exited, out + err).toBe(0);
});

test('market_error_database and builds_compare_empty carry the story texts in both catalogs', () => {
  expect(cat('en').market_error_database).toBe('The market data could not be loaded.');
  expect(cat('fr').market_error_database).toBe("Les données du marché n'ont pas pu être chargées.");
  expect(cat('en').builds_compare_empty).toBe('Pick 2 to 4 saved builds to compare.');
  expect(cat('fr').builds_compare_empty).toBe('Choisissez de 2 à 4 builds enregistrés à comparer.');
});
