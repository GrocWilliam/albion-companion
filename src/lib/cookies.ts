// Browser cookie helper for the preference cookies (`lang`, `server`): path `/`, one year.
export const ONE_YEAR = 60 * 60 * 24 * 365;

export function cookieString(name: string, value: string): string {
  return `${name}=${encodeURIComponent(value)}; path=/; max-age=${ONE_YEAR}; samesite=lax`;
}

export function setCookie(name: string, value: string): void {
  document.cookie = cookieString(name, value);
}
