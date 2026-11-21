import type { Cookies } from '@sveltejs/kit';
import { isServer, SERVER_COOKIE, type Server } from '$lib/servers';
import { config } from './config';

/** The visitor's server: the `server` cookie when valid, else DEFAULT_SERVER. */
export function serverFrom(cookies: Pick<Cookies, 'get'>): Server {
  const value = cookies.get(SERVER_COOKIE);
  return isServer(value) ? value : config.DEFAULT_SERVER;
}
