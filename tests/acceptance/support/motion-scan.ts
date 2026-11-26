// Static scan of Svelte/HTML source for #150: every quoted class list that uses a Tailwind transition or animation
// utility must carry its motion-reduce counterpart in the same list. Reads source text only.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ROOT } from './repo.ts';

/** Every quoted string of a source file ('…', "…", `…`), with its line number (1-based). Quotes do not span lines
 *  except in template literals. */
export function quotedStrings(source: string): { text: string; line: number }[] {
  const out: { text: string; line: number }[] = [];
  const re = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g;
  for (const m of source.matchAll(re)) {
    const line = source.slice(0, m.index).split('\n').length;
    out.push({ text: m[0].slice(1, -1), line });
  }
  return out;
}

/** The Tailwind utility of a class token: the part after its variants (`hover:transition-shadow` → `transition-shadow`). */
const utilityOf = (token: string) => token.split(':').pop() ?? '';

/** Whether a class list uses a transition utility (not `transition-none`) or an animation (not `animate-none`). */
export function motionUtilities(tokens: string[]): { transition: boolean; animation: boolean } {
  const utils = tokens.map(utilityOf);
  return {
    transition: utils.some((u) => (u === 'transition' || u.startsWith('transition-')) && u !== 'transition-none'),
    animation: utils.some((u) => u.startsWith('animate-') && u !== 'animate-none'),
  };
}

export type MotionClassViolation = { file: string; line: number; missing: string; classes: string };

/** The class lists of one source file that use motion without the matching motion-reduce utility. */
export function motionViolations(file: string, source: string): MotionClassViolation[] {
  const out: MotionClassViolation[] = [];
  for (const { text, line } of quotedStrings(source)) {
    const tokens = text.split(/\s+/).filter(Boolean);
    const used = motionUtilities(tokens);
    if (used.transition && !tokens.includes('motion-reduce:transition-none'))
      out.push({ file, line, missing: 'motion-reduce:transition-none', classes: text });
    if (used.animation && !tokens.includes('motion-reduce:animate-none'))
      out.push({ file, line, missing: 'motion-reduce:animate-none', classes: text });
  }
  return out;
}

/** Repository paths of every .svelte file under src/ plus src/app.html (sorted). */
export function svelteAndAppHtml(): string[] {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const p = join(dir, name);
      return statSync(p).isDirectory() ? walk(p) : p.endsWith('.svelte') ? [p] : [];
    });
  return [...walk(join(ROOT, 'src')), join(ROOT, 'src', 'app.html')].map((p) => relative(ROOT, p)).sort();
}

/** Reads a repository file as text. */
export const readRepo = (path: string) => readFileSync(join(ROOT, path), 'utf8');

/** Every class list in the scanned files that uses a transition or animation utility (for a positive control). */
export function motionClassLists(files: string[]): { file: string; classes: string }[] {
  return files.flatMap((file) =>
    quotedStrings(readRepo(file))
      .filter(({ text }) => {
        const used = motionUtilities(text.split(/\s+/).filter(Boolean));
        return used.transition || used.animation;
      })
      .map(({ text }) => ({ file, classes: text })),
  );
}
