// Finds elements with a running CSS transition or animation; works on any playwright-core page.
type MotionPage = { evaluate: <R>(fn: () => R | Promise<R>) => Promise<R> };

export type Motion = { testid: string; tag: string; kind: 'transition' | 'animation'; duration: number };

export async function longMotions(page: MotionPage): Promise<Motion[]> {
  return page.evaluate(() => {
    const secs = (list: string) =>
      list.split(',').map((v) => (v.trim().endsWith('ms') ? parseFloat(v) / 1000 : parseFloat(v)));
    const out: Motion[] = [];
    for (const el of Array.from(document.querySelectorAll('*'))) {
      const s = getComputedStyle(el);
      const base = { testid: el.getAttribute('data-testid') ?? '', tag: el.tagName.toLowerCase() };
      if (s.transitionProperty !== 'none') {
        const d = Math.max(...secs(s.transitionDuration).map((n) => n || 0));
        if (d > 0) out.push({ ...base, kind: 'transition', duration: d });
      }
      if (s.animationName !== 'none') {
        const d = Math.max(...secs(s.animationDuration).map((n) => n || 0));
        if (d > 0) out.push({ ...base, kind: 'animation', duration: d });
      }
    }
    return out;
  });
}
