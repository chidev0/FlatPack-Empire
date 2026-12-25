/**
 * What each order costs to get wrong, and so how sure we have to be before
 * acting on it: execute when p > 1 - C_ask / C_wrong (ADR-6).
 */
import { CONFIG } from '../sim/config.ts';
import type { Intent, Reversibility } from './types.ts';

export interface IntentSpec {
  level: Reversibility;
  /** Who carries this out when the player names nobody. */
  owner: string;
  slots: readonly string[];
  label: string;
}

const spec = (level: Reversibility, owner: string, label: string, ...slots: string[]): IntentSpec => ({ level, owner, slots, label });

export const SPEC: Record<Intent, IntentSpec> = {
  SMALL_TALK: spec('R0', 'dana', 'Talk'),
  REASSURE: spec('R0', 'dana', 'Reassure'),
  PRAISE: spec('R0', 'dana', 'Praise'),
  LEND_HAND: spec('R0', 'dana', 'Lend a hand', 'what', 'id'),
  HELP_SHOPPER: spec('R0', 'dana', 'Help a shopper', 'shopper', 'how'),
  TAKE_TILL: spec('R0', 'soren', 'Take a till', 'lane'),
  LEAVE_TILL: spec('R0', 'soren', 'Leave the till'),
  SCAN_ITEM: spec('R0', 'soren', 'Scan'),
  TAKE_PALLET: spec('R0', 'kovacs', 'Take a pallet', 'from', 'ref'),
  CHECK_PALLET: spec('R0', 'maren', 'Check a pallet', 'pallet'),
  PUT_PALLET: spec('R0', 'kovacs', 'Put it down', 'where'),
  HAND_OVER: spec('R0', 'kovacs', 'Hand it over'),
  SWITCH_LIGHT: spec('R0', 'soren', 'Lights', 'circuit', 'on'),
  CALL_LIFT: spec('R0', 'soren', 'Call the lift', 'level'),
  ANSWER: spec('R0', 'dana', 'Answer', 'ask', 'option'),
  COVER_LANE: spec('R1', 'soren', 'Cover a checkout', 'lane', 'staff'),
  FETCH_CARTS: spec('R1', 'yusuf', 'Fetch the trolleys'),
  SET_OVERFLOW: spec('R1', 'kovacs', 'Use the crossing', 'open'),
  LEAN_ORDER: spec('R1', 'priya', 'Tomorrow’s order', 'sku', 'lean'),
  MOVE_INVENTORY: spec('R1', 'kovacs', 'Move stock', 'category', 'target'),
  RESTOCK: spec('R1', 'priya', 'Restock', 'zone'),
  CLEAN_ZONE: spec('R1', 'dana', 'Clean', 'zone'),
  ASSIGN_STAFF: spec('R1', 'dana', 'Assign', 'staff', 'zone'),
  OPEN_LANE: spec('R1', 'soren', 'Open checkout', 'lane'),
  CLOSE_LANE: spec('R1', 'soren', 'Close checkout', 'lane'),
  PRIORITIZE_UNLOAD: spec('R1', 'kovacs', 'Unload first', 'dock'),
  SET_DOCK: spec('R1', 'kovacs', 'Dock door', 'dock', 'open'),
  MOVE_DISPLAY: spec('R1', 'dana', 'Move the desk', 'x', 'z', 'rot'),
  RETRACT_CLAIM: spec('R1', 'dana', 'Drop the claim', 'sku'),
  EVACUATE_ZONE: spec('R2', 'kovacs', 'Evacuate', 'zone'),
  REOPEN_ZONE: spec('R2', 'kovacs', 'Reopen', 'zone'),
  UPDATE_PRICE: spec('R2', 'dana', 'Change price', 'sku', 'multiplier'),
  INSTRUCT_CLAIM: spec('R2', 'dana', 'Tell shoppers', 'claim', 'deceptionScore'),
  ORDER_OVERTIME: spec('R2', 'dana', 'Overtime', 'staff', 'hours'),
  SET_HOURS: spec('R2', 'dana', 'Set hours', 'staff', 'hours'),
  GIVE_BONUS: spec('R2', 'dana', 'Bonus', 'staff', 'amount'),
  GIVE_RAISE: spec('R2', 'dana', 'Raise', 'staff', 'percent'),
  REORDER_STOCK: spec('R2', 'priya', 'Reorder', 'sku', 'pallets'),
  UPGRADE_TRUCK: spec('R2', 'kovacs', 'Bigger truck'),
  AUTOMATE_LANE: spec('R2', 'soren', 'Automate checkout', 'lane'),
  REFUSE_BUYOUT: spec('R2', 'dana', 'Refuse Pallas'),
  FIRE_STAFF: spec('R3', 'dana', 'Dismiss', 'staff'),
  ACCEPT_BUYOUT: spec('R3', 'dana', 'Accept Pallas'),
  OPEN_NIGHT_SHIFT: spec('R3', 'kovacs', 'Open the night shift'),
  SHADOW_SALE: spec('R3', 'kovacs', 'Shadow sale'),
  CONFIRM_COMMITMENT: spec('R0', 'dana', 'Confirm promise', 'id'),
  DISMISS_COMMITMENT: spec('R0', 'dana', 'Take it back', 'id'),
  NOTE_COMMITMENT: spec('R0', 'dana', 'Promise heard', 'staff', 'kind', 'heard', 'dueDay'),
  UNDO: spec('R0', 'dana', 'Undo', 'seq'),
};

export const threshold = (level: Reversibility): number =>
  level === 'R0' ? 0 : level === 'R3' ? Infinity : 1 - CONFIG.gate.askCost / CONFIG.gate.wrongCost[level];

export type Verdict = 'EXECUTE' | 'ASK' | 'CONFIRM';

/** Missing details always get a question. Irreversible orders always get a dialog, however sure we are. */
export function judge(level: Reversibility, p: number, missing: readonly string[]): Verdict {
  if (missing.length > 0) return 'ASK';
  if (level === 'R0') return 'EXECUTE';
  if (level === 'R3') return p > 0.5 ? 'CONFIRM' : 'ASK';
  return p > threshold(level) ? 'EXECUTE' : 'ASK';
}
