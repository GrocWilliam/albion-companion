import type { ColorToken } from './tokens';

export type ContrastPair = { fg: ColorToken; bg: ColorToken; large: boolean };

export const contrastPairs: ContrastPair[] = [
  { fg: 'parchment', bg: 'ink', large: false },
  { fg: 'parchment', bg: 'iron', large: false },
  { fg: 'gold', bg: 'ink', large: false },
  { fg: 'gold', bg: 'iron', large: false },
  { fg: 'mist', bg: 'ink', large: false },
  { fg: 'mist', bg: 'iron', large: false },
  { fg: 'emerald', bg: 'iron', large: false },
  { fg: 'crimson', bg: 'iron', large: false },
  { fg: 'ink', bg: 'gold', large: false },
  { fg: 'ink', bg: 'parchment', large: false },
  { fg: 'ember', bg: 'ink', large: true },
  { fg: 'emerald', bg: 'ink', large: false },
  { fg: 'crimson', bg: 'ink', large: false },
];
