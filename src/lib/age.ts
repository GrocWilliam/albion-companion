export type Age = { unit: 'min' | 'h' | 'd'; n: number };

/** Age of a past instant, floored: minutes under 60 min, hours under 48 h, else days. Never negative. */
export function ageOf(then: Date | string, now: Date = new Date()): Age {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(then).getTime()) / 60_000));
  if (minutes < 60) return { unit: 'min', n: minutes };
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return { unit: 'h', n: hours };
  return { unit: 'd', n: Math.floor(hours / 24) };
}
