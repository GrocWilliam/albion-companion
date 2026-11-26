// Browser for the e2e tests: connects to $PW_WS_ENDPOINT when set, else launches $CHROMIUM_PATH.
// playwright-core is loaded from $PLAYWRIGHT_DIR/node_modules (it is not a dependency of the project).
import { createRequire } from 'node:module';

type Launcher = {
  connect: (endpoint: string) => Promise<Browser>;
  launch: (options: { executablePath?: string; args?: string[] }) => Promise<Browser>;
};
export type Browser = {
  newContext: (options?: Record<string, unknown>) => Promise<BrowserContext>;
  close: () => Promise<void>;
};
export type BrowserContext = {
  newPage: () => Promise<Page>;
  cookies: () => Promise<{ name: string; value: string }[]>;
  close: () => Promise<void>;
};
export type Page = {
  goto: (url: string) => Promise<unknown>;
  url: () => string;
  reload: () => Promise<unknown>;
  waitForURL: (matcher: string | ((url: URL) => boolean)) => Promise<void>;
  getByTestId: (id: string) => {
    click: () => Promise<void>;
    innerText: () => Promise<string>;
    inputValue: () => Promise<string>;
    selectOption: (value: string) => Promise<unknown>;
    fill: (value: string) => Promise<void>;
    focus: () => Promise<void>;
    isVisible: () => Promise<boolean>;
    waitFor: (opts?: { state?: 'attached' | 'detached' | 'visible' | 'hidden'; timeout?: number }) => Promise<void>;
    getAttribute: (name: string) => Promise<string | null>;
    count: () => Promise<number>;
  };
  keyboard: { press: (key: string) => Promise<void>; type: (text: string) => Promise<void> };
  evaluate: <T>(fn: string | (() => T)) => Promise<T>;
  setViewportSize: (size: { width: number; height: number }) => Promise<void>;
  content: () => Promise<string>;
  close: () => Promise<void>;
  setDefaultTimeout: (ms: number) => void;
};

export async function launchBrowser(): Promise<Browser> {
  const dir = process.env.PLAYWRIGHT_DIR;
  if (!dir) throw new Error('PLAYWRIGHT_DIR is not set');
  const { chromium } = createRequire(`${dir}/node_modules/`)('playwright-core') as { chromium: Launcher };
  const endpoint = process.env.PW_WS_ENDPOINT;
  if (endpoint) return chromium.connect(endpoint);
  return chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
}
