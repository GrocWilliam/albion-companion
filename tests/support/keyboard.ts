// Keyboard helpers for browser tests; work on any playwright-core page.
type KbPage = {
  keyboard: { press: (key: string) => Promise<void> };
  evaluate: <R, A = undefined>(fn: (arg: A) => R | Promise<R>, arg?: A) => Promise<R>;
};

export type Box = { x: number; y: number; width: number; height: number };
export type TabEntry = {
  tag: string;
  testid: string;
  text: string;
  href: string | null;
  box: Box;
  ring: boolean;
};

/** True when the focused element shows the ember (#E07B39) outline (>= 2px) or box-shadow. */
export async function hasEmberFocusRing(page: Pick<KbPage, 'evaluate'>): Promise<boolean> {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el) return false;
    const s = getComputedStyle(el);
    const ember = 'rgb(224, 123, 57)';
    const outline = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 && s.outlineColor === ember;
    return outline || s.boxShadow.includes(ember);
  });
}

/** Presses Tab from the top until focus returns to a visited element, or `max` presses. */
export async function tabWalk(page: KbPage, max: number): Promise<TabEntry[]> {
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    (window as unknown as { __tabSeen: WeakSet<Element> }).__tabSeen = new WeakSet();
  });
  const entries: TabEntry[] = [];
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body || el === document.documentElement) return { kind: 'none' as const };
      const seen = (window as unknown as { __tabSeen: WeakSet<Element> }).__tabSeen;
      if (seen.has(el)) return { kind: 'seen' as const };
      seen.add(el);
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      const ember = 'rgb(224, 123, 57)';
      const ring =
        (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 && s.outlineColor === ember) ||
        s.boxShadow.includes(ember);
      return {
        kind: 'new' as const,
        entry: {
          tag: el.tagName.toLowerCase(),
          testid: el.getAttribute('data-testid') ?? '',
          text: (el.textContent ?? '').trim(),
          href: el.getAttribute('href'),
          box: { x: r.x + window.scrollX, y: r.y + window.scrollY, width: r.width, height: r.height },
          ring,
        },
      };
    });
    if (info.kind === 'seen') break;
    if (info.kind === 'new') entries.push(info.entry);
  }
  return entries;
}

/** The first consecutive pair that breaks the visual (top-to-bottom, left-to-right) order, or null. */
export function inVisualOrder(
  entries: Pick<TabEntry, 'box'>[],
): [(typeof entries)[number], (typeof entries)[number]] | null {
  for (let i = 1; i < entries.length; i++) {
    const a = entries[i - 1].box;
    const b = entries[i].box;
    if (b.y < a.y - 8) return [entries[i - 1], entries[i]];
    const sameRow = Math.abs(b.y + b.height / 2 - (a.y + a.height / 2)) <= 8;
    if (sameRow && b.x < a.x) return [entries[i - 1], entries[i]];
  }
  return null;
}
