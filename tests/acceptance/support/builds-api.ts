// The builds API over HTTP (POST /api/builds, GET /api/builds/<slug>), sent as a chosen client IP.
// Actions and reads only: the expected values stay in the frozen tests.
import http from 'node:http';

export type BuildReply = { status: number; text: string; body: any };

/** Loopback addresses usable as distinct clients: the app sees the request coming from this IP. */
export const CLIENT_A = '127.0.0.1';
export const CLIENT_B = '127.0.0.2';

function send(base: string, method: string, path: string, body: string | undefined, client: string): Promise<BuildReply> {
  const url = new URL(path, base.replace(/\/$/, '') + '/');
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        // The app listens on every interface; 127.0.0.1 is reachable from any loopback source address.
        host: '127.0.0.1',
        port: Number(url.port),
        path: url.pathname + url.search,
        method,
        localAddress: client,
        headers: {
          accept: 'application/json',
          ...(body === undefined ? {} : { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) }),
        },
        timeout: 20_000,
      },
      (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (text += c));
        res.on('end', () => {
          let parsed: any = null;
          try {
            parsed = JSON.parse(text);
          } catch {
            /* not JSON */
          }
          resolve({ status: res.statusCode ?? 0, text, body: parsed });
        });
      },
    );
    req.on('timeout', () => req.destroy(new Error(`${method} ${path} timed out`)));
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

/** POST /api/builds with a JSON body (a string is sent as is, e.g. malformed JSON), from `client`. */
export const saveBuild = (base: string, body: unknown, client = CLIENT_A) =>
  send(base, 'POST', '/api/builds', typeof body === 'string' ? body : JSON.stringify(body), client);

/** GET /api/builds/<slug>. */
export const openBuild = (base: string, slug: string, client = CLIENT_A) =>
  send(base, 'GET', `/api/builds/${slug}`, undefined, client);

/** Sends any method to /api/builds/<slug> (to check builds cannot be edited or deleted). */
export const sendToBuild = (base: string, method: string, slug: string, body?: unknown) =>
  send(base, method, `/api/builds/${slug}`, body === undefined ? undefined : JSON.stringify(body), CLIENT_A);
