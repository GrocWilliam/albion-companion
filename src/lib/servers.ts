// Albion game servers (europe, west = Americas, east = Asia). Pure: usable on the client and the server.
export const SERVERS = ['europe', 'west', 'east'] as const;
export type Server = (typeof SERVERS)[number];
/** Cookie holding the visitor's chosen server. */
export const SERVER_COOKIE = 'server';

export function isServer(value: unknown): value is Server {
  return typeof value === 'string' && (SERVERS as readonly string[]).includes(value);
}
