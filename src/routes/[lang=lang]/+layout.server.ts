import type { LayoutServerLoad } from './$types';
import { isServer, SERVER_COOKIE } from '$lib/servers';
import { config } from '$lib/server/config';

export const load: LayoutServerLoad = ({ cookies }) => {
  const value = cookies.get(SERVER_COOKIE);
  return { server: isServer(value) ? value : config.DEFAULT_SERVER };
};
