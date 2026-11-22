// One craft evaluation from the database: load the data, run the pure calculator, watch the tree's items.
import {
  CraftError,
  evaluateCraft,
  type CraftErrorCode,
  type CraftInput,
  type CraftNode,
  type CraftResult,
} from '../../calc/craft';
import { config } from '../config';
import type { Db } from '../db';
import { watchMissing } from '../market/watchlist';
import { loadCraftData } from './data';

export type CraftRequest = Omit<CraftInput, 'now'>;
export type EvaluateOutcome = { ok: true; result: CraftResult } | { ok: false; code: CraftErrorCode };

function treeIds(node: CraftNode, out: Set<string> = new Set()): Set<string> {
  out.add(node.itemId);
  for (const c of node.children) treeIds(c, out);
  return out;
}

/** Evaluates `input` on `server` at `now`; on success every item of the tree is added to the watchlist (normal). */
export async function evaluateCraftRequest(
  db: Db,
  input: CraftRequest,
  server: string,
  now: Date,
  staleAfterHours: number = config.STALE_AFTER_HOURS,
): Promise<EvaluateOutcome> {
  const data = await loadCraftData(db, { itemId: input.itemId, server, now, staleAfterHours });
  if (!data) return { ok: false, code: 'recipe_not_found' };
  let result: CraftResult;
  try {
    result = evaluateCraft({ ...input, now: now.toISOString() }, data);
  } catch (e) {
    if (e instanceof CraftError) return { ok: false, code: e.code };
    throw e;
  }
  await watchMissing(db, [input.itemId, ...treeIds(result.tree)]);
  return { ok: true, result };
}
