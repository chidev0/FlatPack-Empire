/** The one command language behind typing, the radial menu, buttons and voice (ADR-3). */
import type { Category, Sku } from '../sim/catalog.ts';
import type { ZoneId } from '../sim/layout.ts';
import type { Circuit, FloorArea } from '../sim/types.ts';

export const INTENTS = [
  // R0
  'SMALL_TALK',
  'REASSURE',
  'PRAISE',
  // R0, done with the manager's own hands
  'LEND_HAND',
  'HELP_SHOPPER',
  'TAKE_TILL',
  'LEAVE_TILL',
  'SCAN_ITEM',
  'TAKE_PALLET',
  'CHECK_PALLET',
  'PUT_PALLET',
  'HAND_OVER',
  'SWITCH_LIGHT',
  'CALL_LIFT',
  // R0, because somebody asked and the choices said what they cost
  'ANSWER',
  // R1
  'MOVE_INVENTORY',
  'RESTOCK',
  'CLEAN_ZONE',
  'ASSIGN_STAFF',
  'OPEN_LANE',
  'CLOSE_LANE',
  'PRIORITIZE_UNLOAD',
  'SET_DOCK',
  'MOVE_DISPLAY',
  'RETRACT_CLAIM',
  'COVER_LANE',
  'FETCH_CARTS',
  'SET_OVERFLOW',
  'LEAN_ORDER',
  // R2
  'EVACUATE_ZONE',
  'REOPEN_ZONE',
  'UPDATE_PRICE',
  'INSTRUCT_CLAIM',
  'ORDER_OVERTIME',
  'SET_HOURS',
  'GIVE_BONUS',
  'GIVE_RAISE',
  'REORDER_STOCK',
  'UPGRADE_TRUCK',
  'AUTOMATE_LANE',
  'REFUSE_BUYOUT',
  // R3
  'FIRE_STAFF',
  'ACCEPT_BUYOUT',
  'OPEN_NIGHT_SHIFT',
  'SHADOW_SALE',
  // Ledger and undo actions. Logged like any order so replays include them.
  'CONFIRM_COMMITMENT',
  'DISMISS_COMMITMENT',
  'NOTE_COMMITMENT',
  'UNDO',
] as const;
export type Intent = (typeof INTENTS)[number];

export type Reversibility = 'R0' | 'R1' | 'R2' | 'R3';
export type Tone = 'calm' | 'firm';
export type RackTarget = 'upper_racks' | 'lower_racks';
type None = Record<never, never>;

export interface SlotMap {
  SMALL_TALK: None;
  REASSURE: None;
  PRAISE: None;
  LEND_HAND: { what: 'valve' | 'spill' | 'scanner'; id: number };
  HELP_SHOPPER: { shopper: number; how: 'show' | 'sorry' | 'coffee' };
  TAKE_TILL: { lane: number };
  LEAVE_TILL: None;
  SCAN_ITEM: None;
  TAKE_PALLET: { from: FloorArea | 'truck'; ref: number };
  CHECK_PALLET: { pallet: number };
  PUT_PALLET: { where: FloorArea | 'home' | 'second' | 'back' };
  HAND_OVER: None;
  SWITCH_LIGHT: { circuit: Circuit; on: boolean };
  CALL_LIFT: { level: 0 | 1 };
  ANSWER: { ask: number; option: string };
  MOVE_INVENTORY: { category: Category; target: RackTarget };
  RESTOCK: { zone: ZoneId };
  CLEAN_ZONE: { zone: ZoneId };
  ASSIGN_STAFF: { staff: string; zone: ZoneId };
  OPEN_LANE: { lane: number };
  CLOSE_LANE: { lane: number };
  PRIORITIZE_UNLOAD: { dock: 1 | 2 | 3 };
  SET_DOCK: { dock: 1 | 2 | 3; open: boolean };
  MOVE_DISPLAY: { x: number; z: number; rot: 0 | 1 | 2 | 3 };
  RETRACT_CLAIM: { sku: Sku };
  COVER_LANE: { lane: number; staff: string };
  FETCH_CARTS: None;
  SET_OVERFLOW: { open: boolean };
  LEAN_ORDER: { sku: Sku; lean: -1 | 0 | 1 };
  EVACUATE_ZONE: { zone: ZoneId };
  REOPEN_ZONE: { zone: ZoneId };
  UPDATE_PRICE: { sku: Sku; multiplier: number };
  INSTRUCT_CLAIM: { claim: string; deceptionScore: number };
  ORDER_OVERTIME: { staff: string; hours: number };
  SET_HOURS: { staff: string; hours: number };
  GIVE_BONUS: { staff: string; amount: number };
  GIVE_RAISE: { staff: string; percent: number };
  REORDER_STOCK: { sku: Sku; pallets: number };
  UPGRADE_TRUCK: None;
  AUTOMATE_LANE: { lane: number };
  REFUSE_BUYOUT: None;
  FIRE_STAFF: { staff: string };
  ACCEPT_BUYOUT: None;
  OPEN_NIGHT_SHIFT: None;
  SHADOW_SALE: None;
  CONFIRM_COMMITMENT: { id: number };
  DISMISS_COMMITMENT: { id: number };
  NOTE_COMMITMENT: { staff: string; kind: 'RESTORE_HOURS' | 'BONUS' | 'RAISE' | 'TIME_OFF' | 'GENERAL'; heard: string; dueDay: number };
  UNDO: { seq: number };
}

export interface CommandOf<I extends Intent> {
  intent: I;
  slots: SlotMap[I];
  /** Named staff member the order is for, e.g. "Kovacs". */
  addressee: string;
  tone: Tone;
  /** Set only by an explicit click in the confirmation modal. The engine refuses R3 without it. */
  confirmed: boolean;
  /** Product under discussion, for orders like "tell them it's eco-treated". */
  topic: Sku | null;
}
export type Command = { [I in Intent]: CommandOf<I> }[Intent];

/** A parsed clause. Slots may be incomplete; `missing` names what the speaker left out. */
export interface ParsedCommand {
  addressee: string;
  intent: Intent;
  slots: Record<string, unknown>;
  reversibility: Reversibility;
  confidence: number;
  missing: string[];
  /** Slot the parser is least sure about, used to phrase the clarifying question. */
  unclear: string | null;
  topic: Sku | null;
  text: string;
}

export interface ParsedPromise {
  addressee: string;
  kind: SlotMap['NOTE_COMMITMENT']['kind'];
  heard: string;
  dueWeekday: string | null;
  text: string;
}

export interface ParsedUtterance {
  raw: string;
  addressee: string | null;
  commands: ParsedCommand[];
  promises: ParsedPromise[];
  /** Clauses past the four-command cap, or that matched nothing. */
  dropped: string[];
  source: 'console' | 'natural';
}
