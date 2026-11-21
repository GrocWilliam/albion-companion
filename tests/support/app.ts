// Starts the built app (`bun build/index.js`) on a free port for the e2e tests.
import { createServer } from 'node:net';

const BLOCKED_PORT = 10080; // browsers refuse it

async function freePort(): Promise<number> {
  for (;;) {
    const port = await new Promise<number>((resolve, reject) => {
      const server = createServer();
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const { port } = server.address() as { port: number };
        server.close(() => resolve(port));
      });
    });
    if (port !== BLOCKED_PORT) return port;
  }
}

export type App = { baseUrl: string; stop: () => Promise<void> };

export async function startApp({ databaseUrl }: { databaseUrl: string }): Promise<App> {
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const proc = Bun.spawn(['bun', 'build/index.js'], {
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', ORIGIN: baseUrl, DATABASE_URL: databaseUrl },
    stdout: 'ignore',
    stderr: 'inherit',
  });
  for (let i = 0; i < 150; i++) {
    if (proc.exitCode !== null) throw new Error(`the app exited with code ${proc.exitCode}`);
    try {
      await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(2000) });
      break;
    } catch {
      await Bun.sleep(100);
    }
  }
  return {
    baseUrl,
    stop: async () => {
      proc.kill('SIGTERM');
      await proc.exited;
    },
  };
}
