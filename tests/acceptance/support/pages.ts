// Helpers for the us-144 helper tests: a browser page showing given HTML, no server needed.
import { launchBrowser, type Browser } from '../../support/browser.ts';

export type RawPage = {
  setContent: (html: string) => Promise<void>;
  setDefaultTimeout: (ms: number) => void;
  setDefaultNavigationTimeout: (ms: number) => void;
  keyboard: { press: (key: string) => Promise<void> };
  focus: (selector: string) => Promise<void>;
  locator: (selector: string) => { boundingBox: () => Promise<{ x: number; y: number; width: number; height: number } | null> };
  close: () => Promise<void>;
};

export async function startBrowser(): Promise<Browser> {
  return launchBrowser();
}

export async function openHtml(browser: Browser, html: string): Promise<RawPage> {
  const context = await browser.newContext();
  const page = (await context.newPage()) as unknown as RawPage;
  page.setDefaultTimeout(5000);
  page.setDefaultNavigationTimeout(10000);
  await page.setContent(html);
  return page;
}

export const doc = (body: string, head = '') =>
  `<html lang="en"><head><title>t</title>${head}</head><body>${body}</body></html>`;

/** Focuses the first focusable element the way a keyboard user does (so :focus-visible applies). */
export async function tabToFirst(page: RawPage): Promise<void> {
  await page.keyboard.press('Tab');
}
