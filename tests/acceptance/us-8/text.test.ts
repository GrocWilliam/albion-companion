// #8 criterion on normalizeSearch (src/lib/text.ts).
import { describe, expect, test } from 'bun:test';
import { normalizeSearch } from '../support/dumps.ts';

describe('normalizeSearch', () => {
  test("given normalizeSearch('Épée Large'), then it returns 'epee large'", async () => {
    expect(await normalizeSearch('Épée Large')).toBe('epee large');
  });

  test("given normalizeSearch('Sac de l\\'Adepte'), then it returns 'sac de l\\'adepte'", async () => {
    expect(await normalizeSearch("Sac de l'Adepte")).toBe("sac de l'adepte");
  });
});
