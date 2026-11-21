export const colors = {
  ink: '#14110F',
  iron: '#25232A',
  parchment: '#E9DDC1',
  gold: '#D4A73A',
  ember: '#E07B39',
  emerald: '#3FA77A',
  crimson: '#E5645F',
  mist: '#8FA6BF',
} as const;

export type ColorToken = keyof typeof colors;
