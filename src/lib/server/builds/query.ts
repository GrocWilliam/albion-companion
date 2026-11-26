// Zod schemas of the builds API: the slug and the POST /api/builds body.
import { z } from 'zod';
import { SLOTS, type Slot } from '../../calc/buildFields';
import { EDITOR_DEFAULT_CITY, type EditorState } from '../../buildEditorUrl';
import { SERVERS } from '../../servers';
import { CITY_IDS } from '../market/query';

/** A build slug: 8 characters [A-Za-z0-9]. */
export const slugSchema = z.string().regex(/^[A-Za-z0-9]{8}$/);

const slotSchema = z.strictObject({
  itemId: z.string().min(1).max(200),
  quality: z.number().int().min(1).max(5),
});

/** Slot name → item; unknown slot names are rejected (only `SLOTS`), at least one slot. */
export const slotsSchema = z
  .partialRecord(z.enum(SLOTS), slotSchema)
  .refine((s) => Object.keys(s).length > 0, { message: 'At least one slot is required' });

export const buildBodySchema = z.strictObject({
  name: z.string().trim().min(1).max(60),
  server: z.enum(SERVERS),
  slots: slotsSchema,
});

export type BuildBody = z.output<typeof buildBodySchema>;
export type BuildSlots = BuildBody['slots'];

/** GET /api/builds/<slug>/sheet query: label language and the city whose prices cost the build. */
export const sheetQuerySchema = z.object({
  lang: z.enum(['en', 'fr']).default('en'),
  city: z.enum(CITY_IDS as [string, ...string[]]).default('Caerleon'),
});

// ---- Armory editor (/<lang>/builds/new): the whole state lives in the query string. ----

const editorField = {
  name: z.string().trim().min(1).max(60),
  itemId: z.string().regex(/^[A-Za-z0-9_@]{1,200}$/),
  quality: z.coerce.number().int().min(1).max(5),
  city: z.enum(CITY_IDS as [string, ...string[]]),
  pick: z.enum(SLOTS),
  pq: z.string().trim().min(1).max(100),
  ptier: z.coerce.number().int().min(1).max(8),
  pench: z.coerce.number().int().min(0).max(4),
};

export type EditorQuery = EditorState;
export type EditorSlots = EditorState['slots'];

/**
 * Reads the editor state; each invalid parameter is dropped on its own. `<slot>=<itemId>[:<quality>]`: an invalid
 * quality falls back to 1, an invalid id drops the slot. Item checks against the db are `dropInvalidSlots`.
 */
export function parseEditorQuery(params: URLSearchParams): EditorQuery {
  const read = <K extends keyof typeof editorField>(key: K): z.output<(typeof editorField)[K]> | null => {
    const raw = params.get(key);
    if (raw === null || raw === '') return null;
    const r = editorField[key].safeParse(raw);
    return r.success ? (r.data as z.output<(typeof editorField)[K]>) : null;
  };
  const slots: EditorSlots = {};
  for (const slot of SLOTS) {
    const raw = params.get(slot);
    if (!raw) continue;
    const colon = raw.lastIndexOf(':');
    const id = colon === -1 ? raw : raw.slice(0, colon);
    const itemId = editorField.itemId.safeParse(id);
    if (!itemId.success) continue;
    const q = colon === -1 ? null : editorField.quality.safeParse(raw.slice(colon + 1));
    slots[slot] = { itemId: itemId.data, quality: q?.success ? q.data : 1 };
  }
  return {
    name: read('name') ?? '',
    slots,
    city: read('city') ?? EDITOR_DEFAULT_CITY,
    pick: read('pick'),
    pq: read('pq') ?? '',
    ptier: read('ptier'),
    pench: read('pench'),
  };
}

/** Drops unknown items, items of another slot and an off hand next to a two-handed main hand. */
export function dropInvalidSlots(
  slots: EditorSlots,
  known: Map<string, { slot: Slot | null; twoHanded: boolean }>,
): EditorSlots {
  const out: EditorSlots = {};
  for (const slot of SLOTS) {
    const s = slots[slot];
    if (s && known.get(s.itemId)?.slot === slot) out[slot] = s;
  }
  if (out.mainhand && out.offhand && known.get(out.mainhand.itemId)?.twoHanded) delete out.offhand;
  return out;
}

// ---- Compare page (/<lang>/builds/compare) ----

export type CompareQuery = { ids: string[]; ref: number } | { error: 'count' } | { empty: true };

/** `ids` = 2–4 distinct-or-not slugs; `ref` must be one of them, else the first. */
export function parseCompareQuery(params: URLSearchParams): CompareQuery {
  if (!params.has('ids')) return { empty: true };
  const raw = params.get('ids') ?? '';
  const parts = raw === '' ? [] : raw.split(',');
  if (parts.length < 2 || parts.length > 4) return { error: 'count' };
  const ids: string[] = [];
  for (const p of parts) {
    const r = slugSchema.safeParse(p);
    if (!r.success) return { error: 'count' };
    ids.push(r.data);
  }
  const ref = ids.indexOf(params.get('ref') ?? '');
  return { ids, ref: ref === -1 ? 0 : ref };
}
