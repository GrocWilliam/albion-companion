// Text/background colour pairs read from the `class` attributes of one Svelte or HTML source (#151).
// Pure: a small tag walker, no Svelte compiler. contrast-usage.test.ts checks every pair it finds against
// the registry of contrast-pairs.ts.
import { colors, type ColorToken } from './tokens';

export type UsedColorPair = { fg: ColorToken; bg: ColorToken; alpha: number };

const TOKENS = new Set(Object.keys(colors));
const VOID = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr',
  '!doctype',
]);

/** A set of classes applied together: the static classes of an attribute, or one string literal of an expression. */
type Group = string[];
type ClassInfo = { base: Group; alternatives: Group[] };

const isToken = (t: string): t is ColorToken => TOKENS.has(t);

/** `text-<token>[/<alpha>]`, with any variant prefixes (`hover:`, `focus-visible:`...). */
function textColor(cls: string): { fg: ColorToken; alpha: number } | null {
  const m = /^(?:[\w-]+:)*!?text-([a-z]+)(?:\/(\d+(?:\.\d+)?))?$/.exec(cls);
  if (!m || !isToken(m[1])) return null;
  return { fg: m[1], alpha: m[2] === undefined ? 1 : Number(m[2]) / 100 };
}

/** Opaque, unprefixed `bg-<token>`; `bg-<token>/<alpha>` is translucent and skipped. */
function opaqueBg(group: Group): ColorToken | null {
  for (const cls of group) {
    const m = /^!?bg-([a-z]+)$/.exec(cls);
    if (m && isToken(m[1])) return m[1];
  }
  return null;
}

/** Index just past the string starting at `i` (quote at `i`), template `${}` parts skipped. */
function skipString(src: string, i: number): number {
  const q = src[i];
  let j = i + 1;
  while (j < src.length && src[j] !== q) {
    if (src[j] === '\\') j += 2;
    else if (q === '`' && src[j] === '$' && src[j + 1] === '{') j = skipBraces(src, j + 1);
    else j++;
  }
  return j + 1;
}

/** Index just past the `{...}` block starting at `i` (brace at `i`). */
function skipBraces(src: string, i: number): number {
  let depth = 0;
  let j = i;
  while (j < src.length) {
    const c = src[j];
    if (c === '"' || c === "'" || c === '`') {
      j = skipString(src, j);
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return j + 1;
    j++;
  }
  return j;
}

/** String literals of a JS expression or script (template literals keep their static text). */
function stringLiterals(code: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < code.length) {
    const c = code[i];
    if (c === '/' && code[i + 1] === '/') {
      const nl = code.indexOf('\n', i);
      i = nl < 0 ? code.length : nl;
    } else if (c === '/' && code[i + 1] === '*') {
      const end = code.indexOf('*/', i + 2);
      i = end < 0 ? code.length : end + 2;
    } else if (c === '"' || c === "'" || c === '`') {
      const end = skipString(code, i);
      out.push(code.slice(i + 1, end - 1).replace(/\$\{[^}]*\}/g, ' '));
      i = end;
    } else i++;
  }
  return out;
}

const words = (s: string): string[] => s.split(/\s+/).filter(Boolean);

/** `const|let|var NAME = ...` of the script blocks → the string literals of each initializer. */
function scriptConstants(scripts: string[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const code of scripts) {
    const decl = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/g;
    const starts = [...code.matchAll(decl)];
    for (const [k, m] of starts.entries()) {
      const from = m.index + m[0].length;
      const to = k + 1 < starts.length ? starts[k + 1].index : code.length;
      map.set(m[1], stringLiterals(code.slice(from, to)));
    }
  }
  return map;
}

/** Groups of an expression: each string literal, plus the literals of each script constant it names. */
function expressionGroups(expr: string, constants: Map<string, string[]>): Group[] {
  const groups = stringLiterals(expr).map(words);
  const bare = expr.replace(/(["'`])(?:\\.|(?!\1).)*\1/g, ' ');
  for (const id of new Set(bare.match(/[A-Za-z_$][\w$]*/g) ?? [])) {
    for (const lit of constants.get(id) ?? []) groups.push(words(lit));
  }
  return groups.filter((g) => g.length > 0);
}

/** Splits a class value (`a b {expr} c`) into its static classes and the groups of its expressions. */
function parseClassValue(value: string, constants: Map<string, string[]>, into: ClassInfo): void {
  let i = 0;
  let text = '';
  while (i < value.length) {
    if (value[i] === '{') {
      const end = skipBraces(value, i);
      into.alternatives.push(...expressionGroups(value.slice(i + 1, end - 1), constants));
      text += ' ';
      i = end;
    } else text += value[i++];
  }
  into.base.push(...words(text));
}

type Element = { name: string; bgs: ColorToken[] };

/**
 * Pairs `{fg, bg, alpha}` of every `text-<token>[/<alpha>]` class (variant prefixes included) of one source.
 * Background: the element's own opaque `bg-<token>`, else the nearest enclosing one in the file (a
 * `<Card>` counts as `iron`, `<Card variant="scroll">` as `parchment`), else `ink` (the body). A class
 * coming from an expression (`{cond ? 'bg-gold text-ink' : ''}`, `{variants[v]}`, `{link}` where `link` is a
 * script constant) is paired with a background of the same string first. String literals of the script that no
 * markup reads are checked as if on a top-level element. Duplicates are returned once per (fg, bg, alpha).
 */
export function extractColorPairs(source: string): UsedColorPair[] {
  const scripts: string[] = [];
  const scriptRe = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  for (const m of source.matchAll(scriptRe)) scripts.push(m[1]);
  const constants = scriptConstants(scripts);
  const used = new Set<string>();

  const seen = new Set<string>();
  const out: UsedColorPair[] = [];
  const add = (fg: ColorToken, bg: ColorToken, alpha: number) => {
    const key = `${fg}/${bg}@${alpha}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ fg, bg, alpha });
  };

  /** Records the pairs of one element and returns its possible backgrounds for its children. */
  const visit = (info: ClassInfo, parentBgs: ColorToken[]): ColorToken[] => {
    const baseBg = opaqueBg(info.base);
    const altBgs = info.alternatives.map(opaqueBg).filter((b): b is ColorToken => b !== null);
    const ownBgs = baseBg ? [baseBg] : altBgs.length > 0 ? [...new Set([...altBgs, ...parentBgs])] : parentBgs;
    for (const cls of info.base) {
      const t = textColor(cls);
      if (t) for (const bg of ownBgs) add(t.fg, bg, t.alpha);
    }
    for (const group of info.alternatives) {
      const groupBg = opaqueBg(group);
      const bgs = groupBg ? [groupBg] : baseBg ? [baseBg] : parentBgs;
      for (const cls of group) {
        const t = textColor(cls);
        if (t) for (const bg of bgs) add(t.fg, bg, t.alpha);
      }
    }
    return ownBgs;
  };

  const stack: Element[] = [];
  const currentBgs = (): ColorToken[] => (stack.length ? stack[stack.length - 1].bgs : ['ink']);
  let i = 0;
  while (i < source.length) {
    const c = source[i];
    if (source.startsWith('<!--', i)) {
      const end = source.indexOf('-->', i + 4);
      i = end < 0 ? source.length : end + 3;
      continue;
    }
    if (c === '{') {
      i = skipBraces(source, i);
      continue;
    }
    if (c !== '<') {
      i++;
      continue;
    }
    if (source[i + 1] === '/') {
      const end = source.indexOf('>', i);
      const name = source.slice(i + 2, end < 0 ? source.length : end).trim();
      const at = stack.map((e) => e.name).lastIndexOf(name);
      if (at >= 0) stack.length = at;
      i = end < 0 ? source.length : end + 1;
      continue;
    }
    const nameMatch = /^<([A-Za-z!][\w.:!-]*)/.exec(source.slice(i, i + 200));
    if (!nameMatch) {
      i++;
      continue;
    }
    const name = nameMatch[1];
    const lower = name.toLowerCase();
    // Attributes, honouring quotes and braces.
    let j = i + nameMatch[0].length;
    const info: ClassInfo = { base: [], alternatives: [] };
    const attrs = new Map<string, string>();
    let selfClosing = false;
    while (j < source.length) {
      const ch = source[j];
      if (ch === '>') {
        j++;
        break;
      }
      if (ch === '/' && source[j + 1] === '>') {
        selfClosing = true;
        j += 2;
        break;
      }
      if (/\s/.test(ch)) {
        j++;
        continue;
      }
      if (ch === '{') {
        j = skipBraces(source, j);
        continue;
      }
      const attr = /^[^\s=>/{]+/.exec(source.slice(j, j + 300));
      if (!attr) {
        j++;
        continue;
      }
      const attrName = attr[0];
      j += attrName.length;
      let value: string | null = null;
      if (source[j] === '=') {
        j++;
        const q = source[j];
        if (q === '"' || q === "'") {
          let k = j + 1;
          while (k < source.length && source[k] !== q) k = source[k] === '{' ? skipBraces(source, k) : k + 1;
          value = source.slice(j + 1, k);
          j = k + 1;
        } else if (q === '{') {
          const end = skipBraces(source, j);
          value = source.slice(j, end);
          j = end;
        } else {
          const un = /^[^\s>]+/.exec(source.slice(j)) ?? [''];
          value = un[0];
          j += value.length;
        }
      }
      attrs.set(attrName, value ?? '');
      if (attrName === 'class' && value !== null) {
        parseClassValue(value, constants, info);
        for (const id of value.match(/[A-Za-z_$][\w$]*/g) ?? []) if (constants.has(id)) used.add(id);
      } else if (attrName.startsWith('class:')) info.base.push(attrName.slice('class:'.length));
    }

    let bgs: ColorToken[];
    if (lower === 'script' || lower === 'style') {
      const close = source.indexOf(`</${name}`, j);
      i = close < 0 ? source.length : source.indexOf('>', close) + 1 || source.length;
      continue;
    }
    if (name === 'Card' && !info.base.some((cls) => /^!?bg-/.test(cls))) {
      const variant = attrs.get('variant');
      bgs =
        variant === 'scroll' ? ['parchment'] : variant === undefined || variant === 'iron' ? ['iron'] : currentBgs();
      visit(info, bgs);
    } else bgs = visit(info, currentBgs());
    if (!selfClosing && !VOID.has(lower)) stack.push({ name, bgs });
    i = j;
  }

  // Script strings with colour classes that no class attribute read (helpers, props passed on): top level.
  for (const [id, literals] of constants) {
    if (used.has(id)) continue;
    for (const lit of literals) visit({ base: words(lit), alternatives: [] }, ['ink']);
  }
  return out;
}
