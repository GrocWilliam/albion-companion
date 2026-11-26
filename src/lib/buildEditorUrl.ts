// URLs of the Armory editor (/<lang>/builds/new): its whole state lives in the query string. Pure, client-safe.
import { SLOTS, type Slot } from './calc/buildFields';

export type EditorState = {
  name: string;
  slots: Partial<Record<Slot, { itemId: string; quality: number }>>;
  city: string;
  pick: Slot | null;
  pq: string;
  ptier: number | null;
  pench: number | null;
};

export const EDITOR_DEFAULT_CITY = 'Caerleon';

/** The query entries of a state, in a stable order; defaults and empty values are left out. */
export function editorEntries(s: EditorState): [string, string][] {
  const out: [string, string][] = [];
  if (s.name) out.push(['name', s.name]);
  for (const slot of SLOTS) {
    const v = s.slots[slot];
    if (v) out.push([slot, `${v.itemId}:${v.quality}`]);
  }
  if (s.city && s.city !== EDITOR_DEFAULT_CITY) out.push(['city', s.city]);
  if (s.pick) {
    out.push(['pick', s.pick]);
    if (s.pq) out.push(['pq', s.pq]);
    if (s.ptier !== null) out.push(['ptier', String(s.ptier)]);
    if (s.pench !== null) out.push(['pench', String(s.pench)]);
  }
  return out;
}

/** `/<lang>/builds/new?<query>` of a state (`:` and `@` kept readable in item values). */
export function editorHref(lang: string, s: EditorState): string {
  const q = editorEntries(s)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v).replace(/%3A/g, ':').replace(/%40/g, '@')}`)
    .join('&');
  return `/${lang}/builds/new${q ? '?' + q : ''}`;
}

const closed = (s: EditorState): EditorState => ({ ...s, pick: null, pq: '', ptier: null, pench: null });

/** The state with the slot search opened on `slot` (search filters reset), or closed with `null`. */
export function withPick(s: EditorState, slot: Slot | null): EditorState {
  return slot === null ? closed(s) : { ...s, pick: slot, pq: '', ptier: null, pench: null };
}

/** The state with `slot` holding `itemId` at quality 1, the search closed; a two-handed main hand drops the off hand. */
export function withItem(s: EditorState, slot: Slot, itemId: string, twoHanded: boolean): EditorState {
  const slots = { ...s.slots, [slot]: { itemId, quality: 1 } };
  if (slot === 'mainhand' && twoHanded) delete slots.offhand;
  return { ...closed(s), slots };
}

/** The state with the quality of a filled slot changed. */
export function withQuality(s: EditorState, slot: Slot, quality: number): EditorState {
  const cur = s.slots[slot];
  if (!cur) return s;
  return { ...s, slots: { ...s.slots, [slot]: { itemId: cur.itemId, quality } } };
}

export const withCity = (s: EditorState, city: string): EditorState => ({ ...s, city });
