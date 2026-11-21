// #4 criteria on GET /health of the built app. run.sh starts two instances with the shared shell helpers
// (tests/acceptance/support/stack.sh): APP_URL against a running test db, DOWN_APP_URL with a DATABASE_URL pointing to
// a port where nothing listens. This also covers the container's /health check without Docker.
import { expect, test } from 'bun:test';
import { getHealth } from '../support/health.ts';

const appUrl = (name: string) => {
  const url = process.env[name];
  if (!url) throw new Error(`${name} is not set: the app did not start (see run.sh output)`);
  return url;
};

test('given the app started with a running test db, GET /health answers 200 {"status":"ok"}', async () => {
  const res = await getHealth(appUrl('APP_URL'));
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ status: 'ok' });
});

test('given the app started with a DATABASE_URL where nothing listens, GET /health answers 503 {"status":"down"}', async () => {
  const res = await getHealth(appUrl('DOWN_APP_URL'));
  expect(res.status).toBe(503);
  expect(res.body).toEqual({ status: 'down' });
});
