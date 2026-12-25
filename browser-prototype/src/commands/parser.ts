/**
 * Turns "Kovacs, abandon Bay 1, move birch to upper racks! Dana, slash
 * SHELF-70s by 20%... tell them it's eco-treated" into four orders.
 *
 * A sentence is split at commas and conjunctions wherever a new verb or a new
 * name starts, the person addressed carries over until someone else is named,
 * and each clause runs down one ordered list of patterns. Anything the speaker
 * left out ends up in `missing`, and becomes the question the character asks.
 */
import { ROSTER } from '../npc/roster.ts';
import { CATEGORY_SKU, type Category, type Sku } from '../sim/catalog.ts';
import { CONFIG } from '../sim/config.ts';
import { LAYOUTS } from '../sim/display.ts';
import type { ZoneId } from '../sim/layout.ts';
import { zoneForSku } from '../sim/tasks.ts';
import type { AskKind, CommitmentKind } from '../sim/types.ts';
import { SPEC } from './gate.ts';
import type { Intent, ParsedCommand, ParsedPromise, ParsedUtterance, RackTarget } from './types.ts';

export interface ParseContext {
  /** Whoever the player is talking to, if anyone. */
  addressee: string | null;
  spillZone?: ZoneId | null;
  truckDock?: 1 | 2 | 3 | null;
  /** Questions still waiting for an answer, so “yes, use the crossing” means something. */
  asks?: readonly { id: number; kind: AskKind; who: string }[];
}

// ---------------------------------------------------------------- cleaning up

const NUMBER_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  fifteen: 15, twenty: 20, 'twenty-five': 25, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

function clean(raw: string): string {
  return raw
    .slice(0, 600)
    .replace(/[\u2018\u2019\u02BC`]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '... ')
    .replace(/[\u2013\u2014]/g, ', ')
    .replace(/["*_]/g, ' ')
    .replace(/\b(?:a )?hundred\b/gi, '100')
    .replace(/\btwenty[- ]five\b/gi, '25')
    .replace(/\b([a-z]+)\b/gi, (w) => {
      const n = NUMBER_WORDS[w.toLowerCase()];
      return n === undefined ? w : String(n);
    })
    .replace(/\b(\d) 100\b/g, (_, d: string) => String(Number(d) * 100))
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------------------------------------------------------------- finding things in a clause

const NAMES = ROSTER.map((p) => ({ id: p.id, name: p.name.toLowerCase(), named: p.named }));

function closeEnough(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || b.length < 4) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (a.length < b.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** Exact first; one slip of the tongue is forgiven, at a cost in confidence. */
function findPerson(word: string): { id: string; exact: boolean } | null {
  const w = word.toLowerCase().replace(/'s$|s'$/, '');
  const hit = NAMES.find((n) => n.name === w);
  if (hit) return { id: hit.id, exact: true };
  const near = NAMES.find((n) => n.named && closeEnough(w, n.name));
  return near ? { id: near.id, exact: false } : null;
}

function personIn(text: string): { id: string; exact: boolean } | null {
  let near: { id: string; exact: boolean } | null = null;
  for (const word of text.match(/[a-z']+/gi) ?? []) {
    const p = findPerson(word);
    if (p?.exact) return p;
    near ??= p && word.length > 4 ? p : null;
  }
  return near;
}

const ZONE_WORDS: readonly [RegExp, ZoneId][] = [
  [/\bbay ?(?:number )?1\b|\bflooded bay\b|\bthe flood\b/, 'BAY_1'],
  [/\bbay ?(?:number )?2\b/, 'BAY_2'],
  [/\baisle ?(?:number )?0?1\b/, 'AISLE_01'],
  [/\baisle ?(?:number )?0?2\b/, 'AISLE_02'],
  [/\baisle ?(?:number )?0?3\b/, 'AISLE_03'],
  [/\baisle ?(?:number )?0?4\b/, 'AISLE_04'],
  [/\baisle ?(?:number )?0?5\b/, 'AISLE_05'],
  [/\baisle ?(?:number )?0?6\b/, 'AISLE_06'],
  [/\bdock ?(?:number )?1\b/, 'DOCK_1'],
  [/\bdock ?(?:number )?2\b/, 'DOCK_2'],
  [/\bdock ?(?:number )?3\b/, 'DOCK_3'],
  [/\b(?:showroom )?b1\b/, 'SHOWROOM_B1'],
  [/\b(?:showroom )?b2\b|\bshowroom\b/, 'SHOWROOM_B2'],
  [/\bcheckouts?\b|\btills?\b|\bregisters\b/, 'CHECKOUTS'],
  [/\bmarket(?: hall)?\b/, 'MARKET_HALL'],
  [/\brestaurant\b|\bcanteen\b|\bfood court\b|\b(?:the|our) kitchen\b/, 'RESTAURANT'],
  [/\bbistro\b|\bcafe\b|\bsnack bar\b/, 'BISTRO'],
  [/\bkitchens?\b/, 'KITCHENS'],
  [/\bbedrooms?\b/, 'BEDROOMS'],
  [/\bchildren'?s?\b|\bkids'?\b/, 'CHILDREN'],
  [/\bworkspaces?\b/, 'WORKSPACES'],
  [/\bhome 28\b|\bthe (?:little )?(?:flat|apartment)\b/, 'HOME_28'],
  [/\blanding\b/, 'LANDING'],
  [/\bcrossing\b/, 'CROSSING'],
  [/\bstaging\b/, 'STAGING'],
  [/\bquarantine\b|\bthe cage\b/, 'QUARANTINE'],
  [/\bstaff ?room\b|\bbreak ?room\b/, 'STAFF_ROOM'],
  [/\bcar ?park\b|\bparking(?: lot)?\b/, 'PARKING'],
  [/\breturns\b|\bdamages\b/, 'RETURNS'],
  [/\breceiving\b|\bloading\b|\bthe docks?\b/, 'RECEIVING'],
  [/\boffice\b/, 'OFFICE'],
  [/\bentrance\b|\bfront doors?\b/, 'ENTRANCE'],
  [/\bself[- ]?serve\b/, 'SELF_SERVE'],
];
const zoneIn = (t: string): ZoneId | null => ZONE_WORDS.find(([re]) => re.test(t))?.[1] ?? null;

const SKU_WORDS: readonly [RegExp, Sku, Category][] = [
  [/\bshelf[- ]?70s?\b|\bshel(?:f|ves|ving)\b|\bcubes?\b/, 'SHELF-70', 'shelving'],
  [/\bdesk[- ]?120s?\b|\bdesks?\b|\bworktables?\b/, 'DESK-120', 'desks'],
  [/\bsofa[- ]?300s?\b|\bsofas?\b|\bcouch(?:es)?\b/, 'SOFA-300', 'sofas'],
  [/\bward[- ]?210s?\b|\bwardrobes?\b/, 'WARD-210', 'wardrobes'],
  [/\bmirr[- ]?80s?\b|\bmirrors?\b/, 'MIRR-80', 'mirrors'],
  [/\blamp[- ]?40s?\b|\blamps?\b/, 'LAMP-40', 'lamps'],
  [/\bbirch(?:[- ]?pallets?)?\b|\btimber\b/, 'BIRCH-PALLET', 'birch'],
  [/\bcup[- ]?0?6s?\b|\bcups?\b|\bmugs?\b|\bstoneware\b/, 'CUP-06', 'cups'],
  [/\bbistro[- ]?plates?\b|\bhot plates?\b|\bmeals?\b/, 'BISTRO-PLATE', 'bistro'],
];
const skuIn = (t: string): Sku | null => SKU_WORDS.find(([re]) => re.test(t))?.[1] ?? null;
const categoryIn = (t: string): Category | null => SKU_WORDS.find(([re]) => re.test(t))?.[2] ?? null;

function fractionIn(t: string): number | null {
  const pct = t.match(/(\d+(?:\.\d+)?) ?(?:%|per ?cent)/);
  if (pct) return Number(pct[1]) / 100;
  if (/\bhalf\b/.test(t)) return 0.5;
  if (/\b(?:a|1) third\b/.test(t)) return 1 / 3;
  if (/\b(?:a|1) quarter\b/.test(t)) return 0.25;
  if (/\b(?:a|1) fifth\b/.test(t)) return 0.2;
  if (/\b(?:a|1) tenth\b/.test(t)) return 0.1;
  return null;
}
const laneIn = (t: string): number | null => {
  const m = t.match(/\b(?:checkout|till|lane|register|counter)s? ?(?:number |#)?0?(\d+)\b/);
  return m ? Number(m[1]) : null;
};
const dockIn = (t: string): 1 | 2 | 3 | null => {
  const m = t.match(/\bdock ?(?:number |#)?0?(\d+)\b/);
  return m ? (Number(m[1]) as 1 | 2 | 3) : null;
};
const hoursIn = (t: string): number | null => {
  const m = t.match(/(\d+) ?(?:h|hrs?|hours?)\b/);
  return m ? Number(m[1]) : /\bcouple of hours\b/.test(t) ? 2 : /\ban hour\b/.test(t) ? 1 : null;
};
const moneyIn = (t: string): number | null => {
  const m = t.match(/\$ ?(\d+(?:[.,]\d+)?)(k)?|\b(\d{2,5}) ?(?:dollars|bucks)\b/);
  if (!m) return null;
  const n = Number((m[1] ?? m[3]).replace(',', ''));
  return m[2] ? n * 1000 : n;
};

/** How big a lie is it? Nobody in this store is fireproof. */
const LIES: readonly [RegExp, number][] = [
  [/fire ?proof|water ?proof|indestructible|bullet/, 0.95],
  [/solid oak|hand ?(?:made|crafted|built)|antique|designer|real leather/, 0.78],
  [/organic|carbon|non-?toxic|certified|medical/, 0.66],
  [/eco|green|sustainab|recycled|treated|natural/, 0.55],
  [/last (?:one|few|chance)|limited|almost gone|selling out|today only/, 0.4],
  [/best ?sell|popular|favou?rite|new\b/, 0.22],
  [/birch|in stock|flat ?pack|on sale|cheaper|discount/, 0.05],
];
export const deceptionOf = (claim: string): number => LIES.find(([re]) => re.test(claim.toLowerCase()))?.[1] ?? 0.45;

// ---------------------------------------------------------------- clause patterns

interface Clause {
  text: string;
  addressee: string | null;
  exactName: boolean;
  question: boolean;
  topic: Sku | null;
  zone: ZoneId | null;
  ctx: ParseContext;
}
interface Hit {
  intent: Intent;
  slots?: Record<string, unknown>;
  unclear?: string;
  /** Anything below 1 is the parser admitting it filled a gap. */
  sure?: number;
}
type Pattern = (c: Clause) => Hit | null;

const OUT = /\b(?:evacuate|abandon|clear out|clear|close off|rope off|seal off|seal|shut down|vacate|leave)\b|\bget (?:everyone|everybody|people|shoppers|customers|them) (?:out|away)\b|\beveryone out\b|\beverybody out\b/;
const DOWN = /\b(?:slash|cut|drop|lower|reduce|discount|mark down|markdown)\b|\bhalf price\b/;
/** "Take it off" is only about money when a number comes with it. */
const DOWN_BY = /\b(?:knock|take|off)\b/;
const UP = /\b(?:raise|increase|bump|mark up|put up|hike)\b/;

/** How people answer each question, in the order the options are tried. */
const ANSWERS: Record<AskKind, readonly [RegExp, string][]> = {
  STAGING: [[/\b(?:hold|wait|no|don't)\b/, 'hold'], [/\b(?:crossing|spill|overflow|yes|yeah|sure|go ahead|do it|use it)\b/, 'spill']],
  DAMAGED: [[/\b(?:second round|second|half price|fix)\b/, 'second'], [/\b(?:quarantine|cage|write|bin|no)\b/, 'cage'], [/\b(?:shelf|sell|put it out|full price|out)\b/, 'shelf']],
  LUNCH: [[/\b(?:i'?ll|i will|myself|me)\b/, 'self'], [/\b(?:no|wait|leave|hold)\b/, 'wait'], [/\b(?:lend|yes|yeah|sure|take|send|have)\b/, 'lend']],
  PROMO: [[/\b(?:signs?|pull|take .* down|stop)\b/, 'pull'], [/\b(?:let|leave|no|run)\b/, 'let'], [/\b(?:more|crew|people|yes|fill|restock|put)\b/, 'crew']],
  CARTS: [[/\b(?:no|not now|leave|later)\b/, 'leave'], [/\b(?:yes|yeah|send|fetch|go|sure|get)\b/, 'send']],
  LAST_DESK: [[/\b(?:first|sell|no)\b/, 'sell'], [/\b(?:hold|keep|save|yes|put .* aside)\b/, 'hold']],
  LEAVE_EARLY: [[/\b(?:no|not today|can't|need you|sorry)\b/, 'no'], [/\b(?:yes|yeah|of course|sure|go|promise)\b/, 'yes']],
};

const PATTERNS: readonly Pattern[] = [
  // --- somebody asked something, and this might be the answer
  ({ text, addressee, question, ctx }) => {
    if (question || !ctx.asks) return null;
    for (const a of ctx.asks) {
      if (addressee !== null && addressee !== a.who) continue;
      // A bare yes answers whoever asked. Anything longer has to be about it.
      if (addressee === null && ctx.asks.length > 1 && /^(?:yes|yeah|no|sure|ok(?:ay)?)$/.test(text)) return null;
      const said = ANSWERS[a.kind].find(([re]) => re.test(text));
      const short = text.split(' ').length <= 9;
      const other = /\b(?:bay|aisle|dock|checkout|lane|price|evacuate|restock)\b/.test(text) && !/\bcrossing\b/.test(text);
      if (said && short && !other) return { intent: 'ANSWER', slots: { ask: a.id, option: said[1] } };
    }
    return null;
  },

  // --- console syntax
  ({ text }) => {
    const m = text.match(/^price (\S+)(?: to)? (\$?)(\d*\.?\d+)(%?)$/);
    const sku = m && skuIn(m[1]);
    if (!m || !sku) return null;
    const n = Number(m[3]);
    return { intent: 'UPDATE_PRICE', slots: m[2] || n > 3 && !m[4] ? { sku, dollars: n } : { sku, multiplier: m[4] ? n / 100 : n } };
  },

  // --- kindness first, or "don't worry" reads as an order not to
  ({ text }) => (/\bdon't worry\b|\bit'?s (?:ok|okay|alright|fine)\b|\byou'?re (?:safe|okay|ok|fine|doing (?:fine|great))\b|\bbreathe\b|\bhang in there\b|\bwe'?ve got this\b|\bstay calm\b|\bi'?ve got you\b/.test(text) ? { intent: 'REASSURE' } : null),
  ({ text }) => (/^(?:thanks?|thank you)\b|\bgood (?:job|work|call)\b|\bwell done\b|\bnice (?:work|one|job)\b|\bgreat (?:job|work)\b|\bproud of you\b/.test(text) ? { intent: 'PRAISE' } : null),

  // --- saying things to shoppers
  ({ text, topic }) =>
    /\b(?:stop|quit) (?:saying|telling|claiming)\b|\b(?:drop|retract|take back) (?:the|that) (?:claim|line)\b|\bdon't (?:say|tell|claim)\b/.test(text)
      ? { intent: 'RETRACT_CLAIM', slots: { sku: skuIn(text) ?? topic ?? 'SHELF-70' } }
      : null,
  // Questions and "don't"s are talk, not orders.
  ({ text, question }) => (question || /\b(?:don't|do not|never|no need|hold off|not yet|wait on|forget it)\b/.test(text) ? { intent: 'SMALL_TALK' } : null),
  ({ text }) => {
    const m =
      text.match(/\b(?:tell|say|claim|swear|promise)(?: to)?(?: (?:them|people|shoppers|customers|everyone|folks|everybody))?(?: that)? (?:it's|its|it is|they're|they are|these are|those are|this is|the [a-z0-9- ]+? (?:is|are|was|were)) (.+)$/) ??
      text.match(/\b(?:call|label|sell) (?:it|them|those|these) (?:as )?(.+)$/);
    if (!m) return /^(?:tell|say|claim)\b/.test(text) ? { intent: 'INSTRUCT_CLAIM', unclear: 'claim' } : null;
    const claim = m[1].replace(/[.!,]+$/, '').trim();
    return claim ? { intent: 'INSTRUCT_CLAIM', slots: { claim, deceptionScore: deceptionOf(claim) } } : { intent: 'INSTRUCT_CLAIM', unclear: 'claim' };
  },

  ({ text }) => (/^(?:how|what|why|who|where|when|hi|hello|morning|hey|sorry)\b/.test(text) ? { intent: 'SMALL_TALK' } : null),
  ({ text }) => (/\bvalve\b|\b(?:shut|turn|cut) (?:off )?(?:the )?water\b|\bstop the (?:leak|water|flood)\b/.test(text) ? { intent: 'EVACUATE_ZONE', slots: { zone: 'BAY_1' }, sure: 0.97 } : null),

  // --- things you cannot take back
  ({ text, addressee }) => {
    if (!/\b(?:fire|sack|dismiss|terminate|get rid of)\b(?! ?(?:proof|exit))|\blet [a-z]+ go\b|\blet go of\b|^you'?re fired\b/.test(text)) return null;
    const who = personIn(text)?.id ?? (/^you'?re fired/.test(text) ? addressee : null);
    return { intent: 'FIRE_STAFF', slots: who ? { staff: who } : {}, unclear: 'staff' };
  },
  ({ text }) => (/\b(?:accept|sign|take|agree to|say yes to)\b.*\b(?:pallas|offer|buyout|deal)\b|\bsell (?:out )?to pallas\b/.test(text) ? { intent: 'ACCEPT_BUYOUT' } : null),
  ({ text }) => (/\b(?:refuse|reject|decline|turn down|say no to|no to)\b.*\b(?:pallas|offer|buyout|deal|them)\b/.test(text) ? { intent: 'REFUSE_BUYOUT' } : null),
  ({ text }) => (/\bshadow sale\b|\bsell\b.*\b(?:under the table|off the books)\b/.test(text) ? { intent: 'SHADOW_SALE' } : null),
  ({ text }) => (/\b(?:open|start|run|do)\b.*\b(?:night(?: shift)?|shadow catalog)\b|^night open$/.test(text) ? { intent: 'OPEN_NIGHT_SHIFT' } : null),

  // --- tills and docks
  ({ text }) => {
    if (!/\bautomate\b|\bself[- ]?(?:service|checkout)\b/.test(text)) return null;
    const lane = laneIn(text);
    return { intent: 'AUTOMATE_LANE', slots: lane ? { lane } : {}, unclear: 'lane' };
  },
  ({ text, ctx }) => {
    if (!/\b(?:unload|empty|prioriti[sz]e|focus on|all hands)\b/.test(text) || !/\b(?:dock|truck|trailer|unload)\b/.test(text)) return null;
    const dock = dockIn(text) ?? ctx.truckDock ?? null;
    return { intent: 'PRIORITIZE_UNLOAD', slots: dock ? { dock } : {}, unclear: 'dock', sure: dockIn(text) ? 1 : 0.95 };
  },
  ({ text }) => {
    const m = text.match(/\b(open|close|shut|seal|lock|raise|drop)\b.*\bdock\b/);
    if (!m) return null;
    const dock = dockIn(text);
    return { intent: 'SET_DOCK', slots: { ...(dock ? { dock } : {}), open: m[1] === 'open' || m[1] === 'raise' }, unclear: 'dock' };
  },
  ({ text, addressee }) => {
    // “Hana, take over from Dana on six.” “Put Birk on checkout 6.”
    if (!/\b(?:take over|relieve|swap|cover|put|get|sit|jump)\b/.test(text)) return null;
    const lane = laneIn(text) ?? (Number(text.match(/\bon (\d)\b/)?.[1]) || null);
    if (!lane) return null;
    const after = text.replace(/\b(?:from|for|relieve)\s+[a-z]+/g, '');
    const who = personIn(after)?.id ?? addressee;
    return { intent: 'COVER_LANE', slots: { lane, ...(who && who !== 'soren' ? { staff: who } : {}) }, unclear: 'staff' };
  },
  ({ text }) => (/\b(?:fetch|collect|bring|get|round up)\b.*\b(?:trolleys?|carts?|flatbeds?)\b/.test(text) ? { intent: 'FETCH_CARTS' } : null),
  ({ text }) =>
    /\b(?:use|open|spill|overflow|clear|stop using)\b.*\bcrossing\b/.test(text) && !/\bclean\b/.test(text)
      ? { intent: 'SET_OVERFLOW', slots: { open: !/\b(?:clear|stop using|off)\b/.test(text) } }
      : null,
  ({ text }) => {
    const m = text.match(/\b(open|start|close|shut)\b.*\b(?:checkouts?|tills?|lanes?|registers?)\b/);
    if (!m) return null;
    const lane = laneIn(text);
    return { intent: /open|start/.test(m[1]) ? 'OPEN_LANE' : 'CLOSE_LANE', slots: lane ? { lane } : {}, unclear: 'lane' };
  },

  // --- people's hours and pay
  ({ text, addressee }) => {
    if (!/\b(?:hours|shifts?|fridays?)\b/.test(text)) return null;
    const who = personIn(text)?.id ?? addressee;
    const staff = who ? { staff: who } : {};
    if (/\b(?:restore|give back|put back|reinstate|bring back)\b|\bback on\b|\bfull hours\b|\bback to (?:8|full)\b/.test(text)) return { intent: 'SET_HOURS', slots: { ...staff, hours: hoursIn(text) ?? 8 }, unclear: 'staff' };
    if (/\b(?:cut|reduce|trim|drop|slash|take)\b/.test(text)) return { intent: 'SET_HOURS', slots: { ...staff, hours: Number(text.match(/\bto (\d+)\b/)?.[1] ?? 6) }, unclear: 'staff', sure: /\bto \d/.test(text) ? 1 : 0.94 };
    return null;
  },
  ({ text, addressee }) => {
    if (!/\bovertime\b|\bstay (?:late|on|longer|until|till|\d)|\bdouble shift\b|\b(?:work|do) (?:late|\d+ (?:more|extra))\b/.test(text)) return null;
    const who = personIn(text)?.id ?? addressee;
    const hours = hoursIn(text) ?? (Number(text.match(/\bstay (\d+)\b/)?.[1]) || null);
    return { intent: 'ORDER_OVERTIME', slots: { ...(who ? { staff: who } : {}), hours: hours ?? 2 }, unclear: 'staff', sure: hours ? 1 : 0.95 };
  },
  ({ text, addressee }) => {
    if (!/\bbonus\b/.test(text)) return null;
    const who = personIn(text)?.id ?? (/\byou(?:rself)?\b/.test(text) ? addressee : null);
    const amount = moneyIn(text) ?? (Number(text.match(/\b(\d{2,5})\b/)?.[1]) || null);
    return { intent: 'GIVE_BONUS', slots: { ...(who ? { staff: who } : {}), ...(amount ? { amount } : {}) }, unclear: who ? 'amount' : 'staff' };
  },
  ({ text, addressee }) => {
    if (!/\b(?:give|get|deserves?)\b.*\b(?:raise|pay rise)\b|\braise [a-z]+'s (?:pay|wage)\b/.test(text)) return null;
    const who = personIn(text)?.id ?? (/\byou\b/.test(text) ? addressee : null);
    const by = fractionIn(text);
    return { intent: 'GIVE_RAISE', slots: { ...(who ? { staff: who } : {}), ...(by ? { percent: Math.round(by * 100) } : {}) }, unclear: who ? 'percent' : 'staff' };
  },

  // --- prices
  ({ text, topic }) => {
    const fraction = fractionIn(text);
    if (/\bracks?\b|\bfloor\b/.test(text)) return null;
    const down = DOWN.test(text) || (fraction !== null && DOWN_BY.test(text));
    const up = UP.test(text);
    const set = text.match(/\b(?:price|set|make|put)\b.*\bto \$ ?(\d+)/);
    if (!(down || up || set || /\bprices?\b/.test(text))) return null;
    if (!fraction && !set && !/\bprices?\b/.test(text) && !(skuIn(text) && (down || up))) return null;
    if (zoneIn(text) && !fraction && !set) return null;
    const sku = skuIn(text) ?? (/\b(?:it|them|those|these|that)\b/.test(text) ? topic : null);
    const slots: Record<string, unknown> = sku ? { sku } : {};
    if (set && sku) slots.dollars = Number(set[1]);
    else if (fraction) slots.multiplier = Math.round((up && !down ? 1 + fraction : 1 - fraction) * 1000) / 1000;
    return { intent: 'UPDATE_PRICE', slots, unclear: sku ? 'multiplier' : 'sku' };
  },

  // --- the feature desk is one object, not the stock
  ({ text }) =>
    /\b(?:move|shift|get|pull|push|put|tuck)\b.*\b(?:that|the|this|feature|display) (?:feature |display )?desk\b/.test(text) && !/\bracks?\b|\bstock\b/.test(text)
      ? { intent: 'MOVE_DISPLAY', slots: { x: LAYOUTS.tucked.x, z: LAYOUTS.tucked.z, rot: LAYOUTS.tucked.rot }, sure: 0.97 }
      : null,

  // --- stock
  ({ text, zone }) => {
    if (!/\b(?:move|shift|get|bring|lift|haul|put|carry|stack|raise|save|take)\b/.test(text)) return null;
    const category = categoryIn(text) ?? (/\bpallets?\b|\bstock\b/.test(text) && (zone === 'BAY_1' || /\bbay 1\b/.test(text)) ? 'birch' : null);
    const high = /\b(?:upper|top|high(?:er)?|up|upstairs|reserve|dry|safe|off the (?:floor|ground))\b/.test(text);
    const low = /\b(?:lower|bottom|down|shop floor|shelf|shelves)\b/.test(text) && !high;
    if (!category && !/\bracks?\b/.test(text)) return null;
    const target: RackTarget | null = high ? 'upper_racks' : low ? 'lower_racks' : null;
    if (!target && personIn(text)) return null;
    return { intent: 'MOVE_INVENTORY', slots: { ...(category ? { category } : {}), ...(target ? { target } : {}) }, unclear: category ? 'target' : 'category' };
  },
  ({ text, zone }) => {
    if (!/\b(?:restock|refill|fill(?: up)?|replenish|top up|stock up)\b/.test(text)) return null;
    const sku = skuIn(text);
    const where = zoneIn(text) ?? (sku ? zoneForSku(sku) : /\b(?:it|there)\b/.test(text) ? zone : null);
    return { intent: 'RESTOCK', slots: where ? { zone: where } : {}, unclear: 'zone' };
  },
  ({ text }) => {
    if (!/\b(?:order|reorder|buy|request)\b/.test(text)) return null;
    const sku = skuIn(text);
    const n = Number(text.match(/\b(\d+)\b(?! ?-)/)?.[1]);
    if (!sku) return null;
    return { intent: 'REORDER_STOCK', slots: { sku, ...(n && n <= 40 ? { pallets: n } : {}) }, unclear: 'pallets' };
  },
  ({ text }) => (/\b(?:upgrade|bigger|larger|new)\b.*\btruck\b/.test(text) ? { intent: 'UPGRADE_TRUCK' } : null),

  // --- places
  ({ text, zone }) => {
    if (!/\b(?:reopen|open(?: up)?|let (?:people|shoppers|them|everyone) back)\b/.test(text)) return null;
    const where = zoneIn(text) ?? (/\b(?:it|back)\b/.test(text) ? zone : null);
    return { intent: 'REOPEN_ZONE', slots: where ? { zone: where } : {}, unclear: 'zone' };
  },
  ({ text, zone, ctx }) => {
    if (!/\b(?:clean|mop|wipe|sweep)\b/.test(text)) return null;
    const where = zoneIn(text) ?? ctx.spillZone ?? zone;
    return { intent: 'CLEAN_ZONE', slots: where ? { zone: where } : {}, unclear: 'zone', sure: zoneIn(text) ? 1 : 0.95 };
  },
  ({ text, zone, addressee }) => {
    const other = personIn(text);
    const anyone = other === null && /\b(?:some|any)(?:body|one)\b|\bone of (?:you|them|the crew)\b|\ba pair of hands\b/.test(text);
    const moving = /\b(?:send|assign|put|move|get|need)\b/.test(text) && (other !== null || anyone);
    const going = /^(?:go|head|run|get|come)\b.*\b(?:to|over|on)\b|\b(?:help|cover|stand|work) (?:out )?(?:at|on|in|over)?\b/.test(text);
    if (!moving && !going) return null;
    // “Send somebody” is an order with a hole in it, not an order to whoever is listening.
    const who = other?.id ?? (anyone ? null : addressee);
    const where = zoneIn(text) ?? (/\bthere\b/.test(text) ? zone : null);
    if (!who && !where) return null;
    return { intent: 'ASSIGN_STAFF', slots: { ...(who ? { staff: who } : {}), ...(where ? { zone: where } : {}) }, unclear: where ? 'staff' : 'zone', sure: other && !other.exact ? 0.9 : 1 };
  },
  ({ text, zone }) => {
    if (!OUT.test(text) && !(/\bclose\b|\bshut\b/.test(text) && zoneIn(text))) return null;
    const where = zoneIn(text) ?? (/\b(?:it|there)\b/.test(text) ? zone : null);
    return { intent: 'EVACUATE_ZONE', slots: where ? { zone: where } : {}, unclear: 'zone' };
  },
];

// ---------------------------------------------------------------- promises

const PROMISE_CUE = /\b(?:i'?ll|i will|i promise|we'?ll|we will|you'?ll (?:get|have)|you will (?:get|have)|i'm going to|i'm gonna|gonna|my word|count on)\b/;
const PROMISE_ABOUT: readonly [RegExp, CommitmentKind, string][] = [
  [/\b(?:hours|fridays?|shifts?)\b/, 'RESTORE_HOURS', 'hours restored'],
  [/\bbonus\b|\bextra pay\b/, 'BONUS', 'a bonus'],
  [/\braise\b|\bpay rise\b|\bmore money\b/, 'RAISE', 'a raise'],
  [/\b(?:day|time|week) off\b|\bholiday\b/, 'TIME_OFF', 'time off'],
  [/\bmake (?:it|this) (?:up|right)\b|\bowe you\b|\bmake it up\b/, 'GENERAL', 'you’ll make it right'],
];

function promiseIn(text: string, addressee: string): ParsedPromise | null {
  const about = PROMISE_ABOUT.find(([re]) => re.test(text));
  if (!about) return null;
  const offered = PROMISE_CUE.test(text) || /^(?:a )?bonus (?:after|when|if|once|by)\b/.test(text);
  if (!offered) return null;
  const by = text.match(/\b(?:by|on|before|until) (?:next )?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/);
  const after = text.match(/\bafter (?:the |this )?(flood|weekend|rush|shift|delivery)\b/);
  const soon = /\btomorrow\b/.test(text) ? ' tomorrow' : /\btonight\b/.test(text) ? ' tonight' : /\bnext week\b/.test(text) ? ' next week' : '';
  const when = by ? ` by ${by[1][0].toUpperCase()}${by[1].slice(1)}` : after ? ` after the ${after[1]}` : soon;
  return { addressee, kind: about[1], heard: about[2] + when, dueWeekday: by ? by[1] : null, text };
}

// ---------------------------------------------------------------- putting it together

const VERBS =
  'evacuate|abandon|clear|close|shut|open|reopen|move|shift|get|bring|lift|haul|put|carry|slash|cut|drop|lower|reduce|raise|increase|bump|mark|set|price|tell|say|claim|stop|restock|refill|fill|clean|mop|wipe|sweep|send|assign|unload|prioritize|prioritise|fire|sack|dismiss|let|give|pay|order|reorder|buy|upgrade|automate|accept|sign|refuse|reject|start|run|sell|call|label|thank|thanks|good|well|nice|great|stay|work|restore|save|seal|rope|help|go|head|cover|fetch|collect|use|keep|hold|lend|quarantine|relieve|swap|don\'t|yes|yeah|no|i\'ll|i will|you\'ll|everyone|everybody|do|take';
const STARTS_VERB = new RegExp(`^(?:please |just |also |now |quickly |ok |okay )*(?:${VERBS})\\b`, 'i');
const FILLER = /^(?:hey|ok|okay|alright|right|so|um+|uh+|er+|well|listen|look|please|and|then|also|now|just|quick(?:ly)?|but)\b[, ]*/i;
const POLITE = /^(?:can|could|would|will) you (?:please |just |maybe )*/i;

function splitClauses(sentence: string): string[] {
  const out: string[] = [];
  let rest = sentence;
  for (let guard = 0; guard < 24; guard++) {
    let cut = -1;
    let skip = 0;
    const joint = /,\s*(?:and\s+then\s+|and\s+|then\s+|but\s+)?|\s+and\s+then\s+|\s+and\s+|\s+then\s+|\s+but\s+|\s*&\s*/gi;
    for (let m = joint.exec(rest); m; m = joint.exec(rest)) {
      const after = rest.slice(m.index + m[0].length).replace(FILLER, '');
      const first = after.match(/^[a-z']+/i)?.[0] ?? '';
      const newPerson = findPerson(first)?.exact && /^[a-z']+\s*[,:]/i.test(after);
      if (STARTS_VERB.test(after) || newPerson) {
        cut = m.index;
        skip = m[0].length;
        break;
      }
    }
    if (cut < 0) break;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut + skip);
  }
  out.push(rest);
  return out.map((c) => c.trim()).filter((c) => c.length > 0);
}

export function parseUtterance(raw: string, ctx: ParseContext = { addressee: null }): ParsedUtterance {
  const text = clean(raw);
  const out: ParsedUtterance = { raw, addressee: ctx.addressee, commands: [], promises: [], dropped: [], source: /^(?:price|open lane|close lane|evacuate|restock|night open)\b[a-z0-9 .\-$%]*$/i.test(text) ? 'console' : 'natural' };
  if (!text) return out;

  let addressee = ctx.addressee;
  let exactName = true;
  let topic: Sku | null = null;
  let zone: ZoneId | null = null;
  const talk: ParsedCommand[] = [];

  // Sentences end at . ! ? ; or a trailing-off "...", but not inside a decimal.
  for (const piece of text.match(/(?:[^.!?;]|\.(?=\d))+(?:[.!?;]+|$)/g) ?? []) {
    const question = /\?\s*$/.test(piece);
    for (const chunk of splitClauses(piece.replace(/[.!?;\s]+$/, ''))) {
      let body = chunk;
      for (let i = 0; i < 4 && FILLER.test(body); i++) body = body.replace(FILLER, '');
      const vocative = body.match(/^([a-z']+)\s*(?:[,:]\s*|\s+(?=\S))/i);
      const named = findPerson(vocative?.[1] ?? body);
      if (named && (vocative === null || /[,:]/.test(vocative[0]) || STARTS_VERB.test(body.slice(vocative[0].length)) || POLITE.test(body.slice(vocative[0].length)))) {
        addressee = named.id;
        out.addressee = named.id;
        exactName = named.exact;
        topic = null;
        body = vocative ? body.slice(vocative[0].length) : '';
      } else {
        // "..., Dana" at the end works too.
        const tail = body.match(/,\s*([a-z']+)$/i);
        const last = tail && findPerson(tail[1]);
        if (tail && last?.exact) {
          addressee = last.id;
          body = body.slice(0, tail.index);
        }
      }
      for (let i = 0; i < 4 && FILLER.test(body); i++) body = body.replace(FILLER, '');
      const polite = POLITE.test(body);
      body = body.replace(POLITE, '').trim();
      if (!body) continue;

      const lower = body.toLowerCase();
      const listener = addressee ?? 'dana';
      const promise = promiseIn(lower, listener);
      if (promise) {
        out.promises.push(promise);
        continue;
      }

      const clause: Clause = { text: lower, addressee, exactName, question: question && !polite && !STARTS_VERB.test(lower), topic, zone, ctx };
      let hit: Hit | null = null;
      for (const p of PATTERNS) if ((hit = p(clause))) break;
      if (!hit) {
        out.dropped.push(body);
        continue;
      }

      const spec = SPEC[hit.intent];
      const slots = { ...(hit.slots ?? {}) };
      if (hit.intent === 'INSTRUCT_CLAIM') topic = skuIn(lower) ?? topic;
      if (typeof slots.sku === 'string') topic = slots.sku as Sku;
      else if (typeof slots.category === 'string') topic = CATEGORY_SKU[slots.category as Category];
      if (typeof slots.zone === 'string') zone = slots.zone as ZoneId;
      const missing = spec.slots.filter((k) => slots[k] === undefined && !(k === 'multiplier' && slots.dollars !== undefined));
      const command: ParsedCommand = {
        addressee: addressee ?? spec.owner,
        intent: hit.intent,
        slots,
        reversibility: spec.level,
        confidence: Math.round((hit.sure ?? 1) * (exactName ? 1 : 0.93) * 1000) / 1000,
        missing,
        unclear: missing.length > 0 ? (hit.unclear && missing.includes(hit.unclear) ? hit.unclear : missing[0]) : (hit.unclear ?? spec.slots[0] ?? null),
        topic: topic ?? null,
        text: body,
      };
      if (spec.level === 'R0') talk.push(command);
      else if (out.commands.length < CONFIG.gate.maxCommands) out.commands.push(command);
      else out.dropped.push(body);
    }
  }
  // Pleasantries only matter when there is nothing else to act on.
  if (out.commands.length === 0 && talk.length > 0) out.commands.push(talk[0]);
  return out;
}

// ---------------------------------------------------------------- contradictions

const ACTS_ON_ZONE: Partial<Record<Intent, 'empty' | 'busy'>> = {
  EVACUATE_ZONE: 'empty',
  REOPEN_ZONE: 'busy',
  RESTOCK: 'busy',
  CLEAN_ZONE: 'busy',
  ASSIGN_STAFF: 'busy',
};

/** Pairs that cannot both be meant. Neither runs; the character asks which one you want. */
export function findConflicts(commands: readonly ParsedCommand[]): [number, number][] {
  const pairs: [number, number][] = [];
  for (let i = 0; i < commands.length; i++) {
    for (let j = i + 1; j < commands.length; j++) {
      const a = commands[i];
      const b = commands[j];
      const same = (k: string): boolean => a.slots[k] !== undefined && a.slots[k] === b.slots[k];
      const wants = (x: ParsedCommand): string | undefined => ACTS_ON_ZONE[x.intent];
      const clash =
        (same('zone') && wants(a) && wants(b) && wants(a) !== wants(b)) ||
        (same('lane') && ['OPEN_LANE', 'CLOSE_LANE'].includes(a.intent) && ['OPEN_LANE', 'CLOSE_LANE'].includes(b.intent) && a.intent !== b.intent) ||
        (a.intent === b.intent && a.intent === 'UPDATE_PRICE' && same('sku') && a.slots.multiplier !== b.slots.multiplier) ||
        (a.intent === b.intent && a.intent === 'MOVE_INVENTORY' && same('category') && a.slots.target !== b.slots.target) ||
        (a.intent === b.intent && a.intent === 'SET_DOCK' && same('dock') && a.slots.open !== b.slots.open) ||
        (same('staff') && (a.intent === 'FIRE_STAFF') !== (b.intent === 'FIRE_STAFF')) ||
        (a.intent !== b.intent && [a.intent, b.intent].every((x) => x === 'ACCEPT_BUYOUT' || x === 'REFUSE_BUYOUT'));
      if (clash) pairs.push([i, j]);
    }
  }
  return pairs;
}
