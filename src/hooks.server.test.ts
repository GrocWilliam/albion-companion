import { expect, test } from 'bun:test';

// hooks.server.ts imports the generated Paraglide runtime and the db: load it lazily.
const { crossSiteForm } = await import('./hooks.server');
const post = (origin: string | null, type = 'application/x-www-form-urlencoded') =>
  new Request('http://h/x', {
    method: 'POST',
    headers: { 'content-type': type, ...(origin ? { origin } : {}) },
    body: 'a=1',
  });

test('same host passes whatever the scheme', () => {
  expect(crossSiteForm(post('http://h:81'), 'h:81')).toBe(false);
  expect(crossSiteForm(post('https://h:81'), 'h:81')).toBe(false);
});
test('another host or a missing origin is refused', () => {
  expect(crossSiteForm(post('http://evil'), 'h:81')).toBe(true);
  expect(crossSiteForm(post(null), 'h:81')).toBe(true);
});
test('JSON posts and GETs are not form submissions', () => {
  expect(crossSiteForm(post('http://evil', 'application/json'), 'h')).toBe(false);
  expect(crossSiteForm(new Request('http://h/x'), 'h')).toBe(false);
});
