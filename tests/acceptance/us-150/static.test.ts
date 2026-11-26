// #150 (static): the class lists of the Svelte files and app.html carry their motion-reduce counterparts, and app.css
// has no global * rule and no reduced-motion block.
import { expect, test } from 'bun:test';
import { motionClassLists, motionViolations, readRepo, svelteAndAppHtml } from '../support/motion-scan.ts';

test('every class list in src/**/*.svelte and src/app.html with a transition utility (not transition-none) also has motion-reduce:transition-none, and with an animate- utility (not animate-none) also has motion-reduce:animate-none', () => {
  const files = svelteAndAppHtml();
  expect(files).toContain('src/app.html');
  expect(files.some((f) => f.endsWith('.svelte'))).toBe(true);
  // Positive control: the scan really sees the transition classes of the shared components.
  const lists = motionClassLists(files).map((l) => l.classes);
  expect(lists.some((c) => /(^|\s)transition-shadow(\s|$)/.test(c))).toBe(true);
  const violations = files.flatMap((f) => motionViolations(f, readRepo(f)));
  expect(violations.map((v) => `${v.file}:${v.line} lacks ${v.missing} in "${v.classes}"`)).toEqual([]);
});

test('src/app.css has no rule on * and no prefers-reduced-motion block', () => {
  const css = readRepo('src/app.css').replace(/\/\*[\s\S]*?\*\//g, '');
  expect(css).not.toMatch(/(^|[\s,{};>+~])\*/);
  expect(css).not.toContain('prefers-reduced-motion');
});
