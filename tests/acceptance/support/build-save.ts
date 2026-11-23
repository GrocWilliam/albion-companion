// Saving and opening builds: the editor's `?/save` form action, the saved build page /<lang>/builds/<slug>, and a
// browser visitor. Actions and reads only: the expected values stay in the frozen tests.
import http from 'node:http';
import { createRequire } from 'node:module';
import type { Sql } from './db.ts';
import { catalog, hasTestId, textOf, type Page } from './build-editor.ts';

export type SaveReply = { status: number; location: string | null; html: string };

/** A no-JS form post: POST <base>/<lang>/builds/new?/save&<query> with the field `name`, from a client address. */
export function postSave(
  base: string,
  opts: { lang?: string; query: string; name: string; cookie?: string; client?: string },
): Promise<SaveReply> {
  const b = new URL(base);
  const body = new URLSearchParams({ name: opts.name }).toString();
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port: Number(b.port),
        path: `/${opts.lang ?? 'en'}/builds/new?/save&${opts.query}`,
        method: 'POST',
        localAddress: opts.client ?? '127.0.0.1',
        headers: {
          host: b.host,
          origin: b.origin,
          accept: 'text/html',
          'content-type': 'application/x-www-form-urlencoded',
          'content-length': Buffer.byteLength(body),
          ...(opts.cookie ? { cookie: opts.cookie } : {}),
        },
        timeout: 20_000,
      },
      (res) => {
        let html = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (html += c));
        res.on('end', () =>
          resolve({ status: res.statusCode ?? 0, location: (res.headers.location as string | undefined) ?? null, html }),
        );
      },
    );
    req.on('timeout', () => req.destroy(new Error('save timed out')));
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

/** The slug in a redirect location `/<lang>/builds/<slug>?saved=1` (null when it has another shape). */
export const slugOf = (location: string | null): string | null =>
  /^\/[a-z]{2}\/builds\/([^/?#]+)\?saved=1$/.exec(location ?? '')?.[1] ?? null;

/** GET <base>/<lang>/builds/<slug><query>. */
export async function openSaved(base: string, lang: string, slug: string, query = ''): Promise<Page> {
  const res = await fetch(`${base.replace(/\/$/, '')}/${lang}/builds/${slug}${query}`, {
    redirect: 'manual',
    signal: AbortSignal.timeout(20_000),
  });
  return { status: res.status, html: await res.text() };
}

/** The editor page after a failed save, as the form post answered it. */
export const asPage = (r: SaveReply): Page => ({ status: r.status, html: r.html });

export const saveErrorText = (page: Page) => textOf(page, 'build-save-error');
export const saveFormShown = (page: Page) => hasTestId(page, 'build-save');
export const shareLinkText = (page: Page) => textOf(page, 'build-share-link');
export const showsErrorPage = (page: Page) => hasTestId(page, 'error-page');

/** href of the element `build-edit-link` (entities decoded), null when absent. */
export function editLinkHref(page: Page): string | null {
  const m = /<a\b[^>]*\sdata-testid=["']build-edit-link["'][^>]*>/.exec(page.html);
  const h = m ? /\shref=["']([^"']*)["']/.exec(m[0])?.[1] : undefined;
  return h === undefined ? null : h.replace(/&amp;/g, '&');
}

/** Values of the `builds_*` messages of `lang` whose key matches the pattern. */
export const buildsTexts = (lang: 'en' | 'fr', keyPattern: RegExp): string[] =>
  Object.entries(catalog(lang))
    .filter(([k]) => k.startsWith('builds_') && keyPattern.test(k))
    .map(([, v]) => v);
export const invalidBodyTexts = (lang: 'en' | 'fr') => buildsTexts(lang, /invalid/i);
export const rateLimitTexts = (lang: 'en' | 'fr') => buildsTexts(lang, /rate|limit/i);

/** The server a saved build is stored with. */
export async function serverOfBuild(sql: Sql, slug: string): Promise<string | null> {
  const r = await sql`select server from builds where slug = ${slug}`;
  return (r[0]?.server as string | undefined) ?? null;
}

// ---- browser ----
export async function startSaveBrowser(base: string) {
  const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR + '/')('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  async function visitor() {
    const context = await browser.newContext({ locale: 'en-US' });
    await context.addCookies([{ name: 'server', value: 'europe', url: base }]);
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(base).origin }).catch(() => {});
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.setDefaultNavigationTimeout(10000);
    const tid = (id: string) => page.getByTestId(id);
    const norm = (s: string) => s.replace(/[\s  ]+/g, ' ').trim();
    return {
      open: async (p: string) => {
        await page.goto(base.replace(/\/$/, '') + p);
        await page.waitForSelector('body[data-hydrated="true"]', { state: 'attached' });
      },
      /** Types the name in `build-name-input` and clicks the submit button of the `build-save` form. */
      saveAs: async (name: string) => {
        await tid('build-name-input').fill(name);
        await tid('build-save').locator('button[type="submit"], button:not([type])').first().click();
      },
      waitForPathStart: (prefix: string) => page.waitForURL((u: URL) => u.pathname.startsWith(prefix) && u.pathname !== prefix),
      url: () => new URL(page.url()),
      shareLink: async () => norm((await tid('build-share-link').innerText()) as string),
      textOf: async (id: string) => norm((await tid(id).innerText()) as string),
      allOf: async (id: string) =>
        (await tid(id).evaluateAll((els: Element[]) =>
          els.map((e) => ({
            text: e.textContent ?? '',
            href: e.getAttribute('href') ?? e.querySelector('a')?.getAttribute('href') ?? null,
          })),
        )) as { text: string; href: string | null }[],
      waitForItems: (id: string) => tid(id).first().waitFor(),
      close: () => context.close(),
    };
  }
  return { visitor, close: () => browser.close() };
}
