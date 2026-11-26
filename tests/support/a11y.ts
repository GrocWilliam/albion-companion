// axe-core helpers for browser tests; work on any playwright-core page. axe is injected from node_modules, never a URL.
import { join } from 'node:path';

export type AxeViolation = {
  id: string;
  impact?: string | null;
  help?: string;
  nodes: { target: unknown[] }[];
};

type AxePage = {
  addScriptTag: (options: { path: string }) => Promise<unknown>;
  evaluate: <R, A>(fn: (arg: A) => R | Promise<R>, arg: A) => Promise<R>;
};

const axePath = join(import.meta.dir, '../../node_modules/axe-core/axe.min.js');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

export async function runAxe(page: AxePage): Promise<AxeViolation[]> {
  await page.addScriptTag({ path: axePath });
  const result = await page.evaluate(async (tags: string[]) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const axe = (globalThis as any).axe;
    return axe.run(document, { runOnly: { type: 'tag', values: tags } });
  }, TAGS);
  return (result as { violations: AxeViolation[] }).violations;
}

/** One line per violation: its id and the selectors of its nodes. */
export function formatViolations(violations: AxeViolation[]): string {
  return violations
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.map((t) => String(t)).join(' ')).join(' | ')}`)
    .join('\n');
}
