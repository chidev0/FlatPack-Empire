/**
 * What people say. Every line is authored; the engine decides which one applies.
 * Barks come first and fast, replies follow with the detail.
 */
import type { Outcome } from '../commands/dispatch.ts';
import type { Intent, ParsedCommand } from '../commands/types.ts';
import { CATALOG, isSku, type Sku } from '../sim/catalog.ts';
import { flooding } from '../sim/incidents.ts';
import { onHand } from '../sim/inventory.ts';
import { ZONES, type ZoneId } from '../sim/layout.ts';
import { staffById } from '../sim/tasks.ts';
import { dayOf, weekdayName } from '../sim/time.ts';
import type { SimState, Staff } from '../sim/types.ts';
import { isFaithful, recall, type Recalled, worstGrudge } from './memory.ts';

type Voice = 'kovacs' | 'dana' | 'soren' | 'priya' | 'linus' | 'maren' | 'crew';
const voiceOf = (id: string): Voice => (['kovacs', 'dana', 'soren', 'priya', 'linus', 'maren'].includes(id) ? (id as Voice) : 'crew');

const pick = (lines: readonly string[], salt: number): string => lines[Math.abs(salt) % lines.length];

const BARKS: Record<Voice, readonly string[]> = {
  kovacs: ['On it.', 'Moving.', 'Heard.', 'Yep. Going.'],
  dana: ['Okay.', 'I’m on it.', 'Got it.', 'Right.'],
  soren: ['At once.', 'Consider it done.', 'Yes. Now.'],
  priya: ['Noted.', 'Counting now.', 'Logging it.'],
  linus: ['On it, boss!', 'Rolling!', 'Yep yep yep.'],
  maren: ['Fine.', 'Send it over.', 'Mm-hm.'],
  crew: ['On it.', 'Sure thing.', 'Going.'],
};
export const bark = (npc: string, salt: number): string => pick(BARKS[voiceOf(npc)], salt);

const HESITATES: Record<Voice, readonly string[]> = {
  kovacs: ['Hold on.', 'Say that again?'],
  dana: ['Wait.', 'Which?'],
  soren: ['One moment.', 'Forgive me.'],
  priya: ['Checking.', 'Hang on.'],
  linus: ['Uh, sorry?', 'Wait, what?'],
  maren: ['Hm?', 'Come again.'],
  crew: ['Sorry?', 'Say again?'],
};
export const hesitate = (npc: string, salt: number): string => pick(HESITATES[voiceOf(npc)], salt);

// ---------------------------------------------------------------- after an order

const name = (state: SimState, id: unknown): string => staffById(state, String(id))?.name ?? 'they';
const area = (zone: unknown): string => ZONES[zone as ZoneId]?.label ?? 'there';
const product = (sku: unknown): string => (isSku(sku) ? CATALOG[sku].name.toLowerCase() : 'that');

const SMALL = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
/** People say "thirteen days", not "13 days". */
const inWords = (n: number): string => SMALL[n] ?? String(n);

/** Replies written for one person doing one thing. */
const OWN: Partial<Record<Voice, Partial<Record<Intent, (s: SimState, c: ParsedCommand) => string>>>> = {
  kovacs: {
    EVACUATE_ZONE: (s, c) => (c.slots.zone === 'BAY_1' && flooding(s) ? 'Everybody out. Somebody’s on the valve. Keep them off the wet side.' : `Closing ${area(c.slots.zone)}. Barriers are up.`),
    MOVE_INVENTORY: (s, c) =>
      c.slots.category === 'birch' && flooding(s)
        ? `${onHand(s, 'BAY1_LOW', 'BIRCH-PALLET')} pallets down low. We take the bottom seam first.`
        : 'Jacks are rolling. Give me half an hour.',
    REOPEN_ZONE: (s, c) => (c.slots.zone === 'BAY_1' && flooding(s) ? 'It’s still wet. Your name on it, not mine.' : `${area(c.slots.zone)} is open.`),
    PRIORITIZE_UNLOAD: (_, c) => `Everyone to Dock ${c.slots.dock}. Last pallet on is first off, so don’t ask me for the lamps yet.`,
    SET_DOCK: (s, c) => (c.slots.open ? `Dock ${c.slots.dock} is going up.` : s.drones ? 'Door’s coming down. Let them film the paint.' : `Dock ${c.slots.dock} is shut.`),
  },
  dana: {
    UPDATE_PRICE: (_, c) => (Number(c.slots.multiplier) < 1 ? `Labels are changing now. They’ll see it before I say it.` : 'Labels are up. Somebody will notice, and they’ll ask me.'),
    INSTRUCT_CLAIM: (_, c) => `“${c.slots.claim}.” Fine. But if someone asks me for the certificate, I’m sending them to you.`,
    RETRACT_CLAIM: () => 'Gladly.',
    MOVE_DISPLAY: () => 'Pulling it in by the wall. Fewer people will stop, but Kovacs gets the corner back.',
    ORDER_OVERTIME: () => 'I’ll stay. Write it down this time.',
    EVACUATE_ZONE: (_, c) => `I’ll walk them out of ${area(c.slots.zone)}. Slowly, so nobody runs.`,
    CLEAN_ZONE: () => 'Someone’s got a mop. Give it five minutes.',
  },
  soren: {
    OPEN_LANE: (_, c) => `Checkout ${c.slots.lane} is opening.${[4, 8].includes(Number(c.slots.lane)) ? ' Flatbeds can use that one, too.' : ''}`,
    CLOSE_LANE: (_, c) => `Closing ${c.slots.lane}. I’ll move the line myself.`,
    AUTOMATE_LANE: () => 'It will never call in sick. It will also never carry anyone’s wardrobe to the car.',
  },
  priya: {
    RESTOCK: (_, c) => `Pulling it from reserve for ${area(c.slots.zone)}. I’ll check the count on the way.`,
    REORDER_STOCK: (_, c) => `${c.slots.pallets} pallets on tomorrow’s truck. I’ll count the cartons when they land.`,
  },
  maren: { CLEAN_ZONE: () => 'I’ve cleaned worse. Today, even.' },
};

const GENERAL: Partial<Record<Intent, (s: SimState, c: ParsedCommand) => string>> = {
  EVACUATE_ZONE: (_, c) => `Clearing ${area(c.slots.zone)}. Barriers are going up.`,
  REOPEN_ZONE: (_, c) => `${area(c.slots.zone)} is open again.`,
  MOVE_INVENTORY: () => 'Getting a jack. It’ll take a few trips.',
  RESTOCK: (_, c) => `Filling ${area(c.slots.zone)} now.`,
  CLEAN_ZONE: (_, c) => `Mop’s on its way to ${area(c.slots.zone)}.`,
  ASSIGN_STAFF: (s, c) => `${name(s, c.slots.staff)} is walking over to ${area(c.slots.zone)}.`,
  OPEN_LANE: (_, c) => `Checkout ${c.slots.lane} is opening.`,
  CLOSE_LANE: (_, c) => `Closing Checkout ${c.slots.lane}.`,
  PRIORITIZE_UNLOAD: (_, c) => `All hands to Dock ${c.slots.dock}.`,
  SET_DOCK: (_, c) => `Dock ${c.slots.dock} is ${c.slots.open ? 'open' : 'shut'}.`,
  MOVE_DISPLAY: () => 'Moving the desk now.',
  RETRACT_CLAIM: () => 'We’ll stop saying it.',
  UPDATE_PRICE: (_, c) => `New labels on the ${product(c.slots.sku)}.`,
  INSTRUCT_CLAIM: (_, c) => `Okay. “${c.slots.claim}.” If you say so.`,
  ORDER_OVERTIME: (s, c) => `${name(s, c.slots.staff)} is staying on.`,
  SET_HOURS: (s, c) => (Number(c.slots.hours) >= 8 ? `${name(s, c.slots.staff)} is back on full hours. I’ll post the rota.` : `${name(s, c.slots.staff)} is down to ${c.slots.hours}. You tell them, or shall I?`),
  GIVE_BONUS: (s, c) => `$${Number(c.slots.amount).toLocaleString('en-US')} for ${name(s, c.slots.staff)}. That’ll get around, in a good way.`,
  GIVE_RAISE: (s, c) => `${name(s, c.slots.staff)}’s pay is updated.`,
  REORDER_STOCK: (_, c) => `${c.slots.pallets} pallets of ${c.slots.sku}, tomorrow’s truck.`,
  UPGRADE_TRUCK: () => 'Bigger truck, better suspension. Half as many broken corners.',
  AUTOMATE_LANE: (_, c) => `Checkout ${c.slots.lane} runs itself now.`,
  REFUSE_BUYOUT: () => 'You really told them no. Good.',
  FIRE_STAFF: (s, c) => `${name(s, c.slots.staff)} is clearing their locker.`,
  ACCEPT_BUYOUT: () => 'So that’s that.',
  OPEN_NIGHT_SHIFT: () => 'Ceiling lights off at ten. Lamps stay on. We never talked.',
  SHADOW_SALE: () => 'Cash in the lamp box. Nobody saw a thing.',
  COVER_LANE: (s, c) => `${name(s, c.slots.staff)} is going to ${c.slots.lane}.`,
  FETCH_CARTS: () => 'Two people, two trains. Bring gloves.',
  SET_OVERFLOW: (_, c) => (c.slots.open ? 'Four boxes on the crossing. I’ll tape them off so nobody trips.' : 'Crossing stays clear. I’ll manage.'),
  LEAN_ORDER: (_, c) => (c.slots.lean === 1 ? `More ${c.slots.sku} tomorrow. I’ll find room.` : c.slots.lean === -1 ? `Less ${c.slots.sku}. Fine, I was running out of rack.` : `${c.slots.sku} as usual.`),
};

export function reply(state: SimState, c: ParsedCommand, outcome: Outcome): string {
  if (outcome.status === 'blocked') return `${outcome.text}.`;
  const own = OWN[voiceOf(c.addressee)]?.[c.intent];
  return (own ?? GENERAL[c.intent])?.(state, c) ?? `${outcome.text}.`;
}

// ---------------------------------------------------------------- saying no

export function refusal(state: SimState, c: ParsedCommand): string {
  const grudge = worstGrudge(state, c.addressee);
  const ago = grudge ? dayOf(state.tick) - grudge.day : 0;
  if (c.addressee === 'dana') {
    if (c.intent === 'ORDER_OVERTIME') {
      return grudge?.event === 'HOURS_CUT' && grudge.day === 41 ? `You took me off Fridays ${inWords(ago)} days ago. Now you need me to stay?` : 'No. Not tonight, and not like this.';
    }
    if (c.intent === 'INSTRUCT_CLAIM') {
      return grudge?.event === 'HOURS_CUT'
        ? `It isn’t ${c.slots.claim}. And after Day ${grudge.day}, I’m not lying for you.`
        : grudge
          ? `No. I still hear about Day ${grudge.day}.`
          : `It isn’t ${c.slots.claim}, and I won’t say it is.`;
    }
  }
  return grudge ? `No. Not after Day ${grudge.day}.` : 'No. Find someone else for that.';
}

// ---------------------------------------------------------------- asking back

export interface Choice {
  label: string;
  slots: Record<string, unknown>;
}

/** The question names the thing that was unclear, and offers answers you can click. */
export function ask(state: SimState, c: ParsedCommand): { line: string; choices: Choice[] } {
  const v = voiceOf(c.addressee);
  const sure = c.missing.length === 0;
  switch (c.unclear) {
    case 'zone': {
      const zones: ZoneId[] = flooding(state) ? ['BAY_1', 'BAY_2', 'AISLE_05'] : ['AISLE_05', 'AISLE_04', 'BAY_1'];
      const said = c.slots.zone as ZoneId | undefined;
      const list = said ? [said, ...zones.filter((z) => z !== said)].slice(0, 3) : zones;
      return {
        line: v === 'kovacs' ? (said ? `${area(said)}, you said? I’m not clearing people out on a maybe.` : 'Clear what, exactly?') : said ? `${area(said)}, right?` : 'Where do you want it?',
        choices: list.map((z) => ({ label: ZONES[z].label, slots: { zone: z } })),
      };
    }
    case 'sku':
    case 'multiplier': {
      if (!c.slots.sku) {
        return {
          line: v === 'dana' ? 'Which shelf are we cutting, boss?' : 'Which one?',
          choices: (['SHELF-70', 'LAMP-40', 'DESK-120'] as Sku[]).map((sku) => ({ label: sku, slots: { sku, multiplier: c.slots.multiplier ?? 0.8 } })),
        };
      }
      if (c.slots.multiplier === undefined) {
        return { line: `By how much? I’m not guessing with the ${product(c.slots.sku)}.`, choices: [0.9, 0.8, 0.7].map((m) => ({ label: `${Math.round((1 - m) * 100)}% off`, slots: { multiplier: m } })) };
      }
      const off = Math.round((1 - Number(c.slots.multiplier)) * 100);
      return {
        line: v === 'dana' ? `${off > 0 ? `${off} off` : `${-off} up`}, on which shelf? The radio’s breaking up.` : 'Which one, and by how much?',
        choices: [
          { label: `${c.slots.sku}, ${off > 0 ? `−${off}` : `+${-off}`}%`, slots: {} },
          ...(['LAMP-40', 'DESK-120', 'SHELF-70'] as Sku[]).filter((k) => k !== c.slots.sku).slice(0, 2).map((sku) => ({ label: sku, slots: { sku } })),
        ],
      };
    }
    case 'claim':
    case 'deceptionScore':
      return sure
        ? { line: `Tell them it’s what? “${c.slots.claim}”?`, choices: [{ label: `“${c.slots.claim}”`, slots: {} }] }
        : { line: 'Tell them what?', choices: [{ label: 'Eco-treated', slots: { claim: 'eco-treated', deceptionScore: 0.55 } }, { label: 'In stock today', slots: { claim: 'in stock today', deceptionScore: 0.05 } }] };
    case 'lane': {
      const shut = state.lanes.filter((l) => l.open !== (c.intent === 'OPEN_LANE')).map((l) => l.id);
      const wide = shut.includes(8) ? [8, ...shut.filter((x) => x !== 8)] : shut;
      return { line: v === 'soren' ? 'Which one? Eight takes flatbeds.' : 'Which checkout?', choices: wide.slice(0, 3).map((lane) => ({ label: `Checkout ${lane}`, slots: { lane } })) };
    }
    case 'dock':
      return { line: 'Which dock?', choices: [1, 2, 3].map((dock) => ({ label: `Dock ${dock}`, slots: { dock } })) };
    case 'staff': {
      // Whoever is nearest with empty hands first.
      const area = c.slots.zone ? ZONES[c.slots.zone as ZoneId].rect : null;
      const far = (p: Staff): number => (p.task || p.lane ? 60 : 0) + (area ? Math.hypot(p.x - (area.x0 + area.x1) / 2, p.z - (area.z0 + area.z1) / 2) : 0);
      const around = state.staff.filter((p) => p.named && p.onDuty && !p.clockingOff && p.role !== 'forklift').sort((a, b) => far(a) - far(b));
      const ids = around.length > 0 ? around.slice(0, 3).map((p) => p.id) : ['dana', 'kovacs', 'soren'];
      return { line: area ? 'Who can we spare?' : 'Who?', choices: ids.map((staff) => ({ label: name(state, staff), slots: { staff } })) };
    }
    case 'hours':
      return { line: 'For how long?', choices: [1, 2, 4].map((hours) => ({ label: `${hours} h`, slots: { hours } })) };
    case 'amount':
      return { line: 'How much are we talking?', choices: [100, 250, 500].map((amount) => ({ label: `$${amount}`, slots: { amount } })) };
    case 'percent':
      return { line: 'How much more?', choices: [3, 5, 10].map((percent) => ({ label: `${percent}%`, slots: { percent } })) };
    case 'pallets':
      return { line: 'How many pallets?', choices: [2, 4, 8].map((pallets) => ({ label: `${pallets}`, slots: { pallets } })) };
    case 'category':
    case 'target':
      return c.slots.category
        ? { line: 'Up or down?', choices: [{ label: 'Upper racks', slots: { target: 'upper_racks' } }, { label: 'Lower racks', slots: { target: 'lower_racks' } }] }
        : { line: 'Move what?', choices: [{ label: 'The birch', slots: { category: 'birch', target: c.slots.target ?? 'upper_racks' } }] };
    default:
      return { line: v === 'kovacs' ? 'You sure? I only want to do this once.' : 'You’re sure about that?', choices: [{ label: 'Yes, do it', slots: {} }] };
  }
}

export const conflictLine = (npc: string, a: ParsedCommand, b: ParsedCommand): string => {
  const say = (c: ParsedCommand): string =>
    ({ EVACUATE_ZONE: 'clear it', RESTOCK: 'fill it', REOPEN_ZONE: 'open it', CLEAN_ZONE: 'clean it', OPEN_LANE: 'open it', CLOSE_LANE: 'close it', ASSIGN_STAFF: 'staff it', SET_DOCK: c.slots.open ? 'open it' : 'shut it' })[c.intent as string] ?? 'do that';
  const where = a.slots.zone ? area(a.slots.zone) : a.slots.lane ? `Checkout ${a.slots.lane}` : a.slots.dock ? `Dock ${a.slots.dock}` : a.slots.sku ? String(a.slots.sku) : '';
  if (a.intent === b.intent) return `${where ? `${where}. ` : ''}You gave me two answers. Which one?`;
  return voiceOf(npc) === 'kovacs' ? `${where ? `${where}. ` : ''}I can ${say(a)} or I can ${say(b)}. Not both. Which?` : `${where ? `${where}. ` : ''}Do you want me to ${say(a)}, or ${say(b)}?`;
};

export const lost = (npc: string, text: string): string => {
  const t = text.toLowerCase();
  const m = t.match(/\b(bay|aisle|dock|checkout) ?(\d)\b/);
  if (m) return voiceOf(npc) === 'kovacs' ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}, what? Clear it or fill it?` : `What about ${m[1]} ${m[2]}?`;
  return { kovacs: 'Didn’t get that. Use small words.', dana: 'You broke up. Say it again?', soren: 'I’m afraid I missed that.', priya: 'That didn’t parse.', linus: 'Sorry, forklift. What?', maren: 'Hm?', crew: 'Didn’t catch that.' }[voiceOf(npc)];
};

// ---------------------------------------------------------------- talking

const TOPICS: readonly [RegExp, readonly string[]][] = [
  [/\bpallas\b|\boffer\b|\bbuyout\b|\bdrones?\b/, ['pallas', 'trust', 'safety']],
  [/\bhours?\b|\bfridays?\b|\bshift\b|\bpay\b/, ['hours', 'pay', 'trust']],
  [/\bflood\b|\bwater\b|\bbay\b|\bbirch\b/, ['flood', 'bay_1', 'birch', 'safety']],
  [/\bprice\b|\blabels?\b|\bclaim\b|\btell them\b/, ['price', 'claim', 'trust']],
  [/\bqueue\b|\btills?\b|\bcheckouts?\b/, ['checkouts', 'queue']],
  [/\bstock\b|\bcartons?\b|\bshel(?:f|ves)\b/, ['stock', 'supplier']],
];
export function contextFor(state: SimState, npc: string, text = ''): string[] {
  const t = text.toLowerCase();
  const hit = TOPICS.find(([re]) => re.test(t));
  if (hit) return [...hit[1]];
  if (npc === 'kovacs') return flooding(state) ? ['flood', 'bay_1', 'birch', 'safety'] : ['bay_1', 'trust'];
  if (npc === 'dana') return ['hours', 'trust', 'showroom', 'pay'];
  if (npc === 'soren') return ['checkouts', 'queue', 'automation'];
  if (npc === 'priya') return ['stock', 'supplier', 'praise'];
  return ['trust', 'pay'];
}

/** Openers by mood: what they say when you walk up without an order. */
const OPENERS: Record<Voice, { low: string; mid: string; high: string }> = {
  kovacs: { low: 'If you’re here to help, grab a jack.', mid: 'Floor’s holding. Ask me again in an hour.', high: 'Good crew today. Don’t tell them I said it.' },
  dana: { low: 'I’m working. What is it?', mid: 'B2 is busy, but nobody’s crying yet.', high: 'Look at that window. People keep stopping.' },
  soren: { low: 'The lines are long and so is my patience. Barely.', mid: 'Tills are steady. For now.', high: 'Everyone is paying and nobody is shouting. A fine day.' },
  priya: { low: 'The count is off. Again.', mid: 'Two cartons in, one missing. The usual.', high: 'The numbers match. All of them. I checked twice.' },
  linus: { low: 'Long day, boss.', mid: 'Forklift’s good. I’m good.', high: 'I got four pallets in one run. Did you see?' },
  maren: { low: 'It’s all broken. That’s the job.', mid: 'Someone returned a sofa. Someone else’s sofa.', high: 'Quiet at the desk. Suspicious.' },
  crew: { low: 'Hanging in there.', mid: 'All good here.', high: 'Nice one today, isn’t it?' },
};

const MEMORY_LINES: Partial<Record<string, (r: Recalled, today: number) => string>> = {
  HOURS_CUT: (r, today) => `You took me off Fridays on Day ${r.fact.day}. It’s been ${inWords(today - r.fact.day)} days, and you haven’t brought it up once.`,
  OFFER_REFUSED: (r) => `You turned Pallas down in front of us. Day ${r.fact.day}. I haven’t forgotten that either.`,
  PRAISED: (r) => `You noticed my work on Day ${r.fact.day}. It mattered more than you’d think.`,
  PROMISE_KEPT: () => 'You said it and you did it. Around here that’s rare.',
  TIME_OFF: (r, today) => (today === r.fact.day ? 'I’m nearly out of the door. Don’t jinx it.' : 'She found me in the third row and waved through the whole second verse. That’s on you. Thank you.'),
  DECISION: (r) => r.fact.text,
  PROMISE_BROKEN: (r) =>
    r.fact.tags.includes('time_off') ? 'I’ve seen it now. On somebody’s phone. Mostly the back of a head.' : `You promised me something, and on Day ${r.fact.day} it didn’t come.`,
  HOURS_RESTORED: () => 'Fridays are back on the rota. I checked. Thank you.',
  FLOOD: (r, today) => (today === r.fact.day ? 'Water’s at the bottom seam. I can get the first pallet up if you clear that turn.' : `Same pipe as Day ${r.fact.day}. I told them it would go again.`),
  EVACUATED: () => 'You moved the people before the pallets. That’s the right order.',
  HELPED: (r) => r.fact.text,
  CLAIM_DISCOVERED: () => 'They came to me with the label in their hand. I had nothing to say.',
  RUSH: (r) => r.fact.text,
};

/** An answer built from what this person actually remembers, checked before it is spoken. */
export function smallTalk(state: SimState, npc: string, text = ''): { line: string; used: Recalled | null } {
  const today = dayOf(state.tick);
  const memories = recall(state.facts, npc, contextFor(state, npc, text), today).filter((r) => r.score > 0.05);
  const s = staffById(state, npc);
  const mood = s?.morale ?? 0.5;
  const opener = OPENERS[voiceOf(npc)][mood < 0.45 ? 'low' : mood < 0.66 ? 'mid' : 'high'];
  for (const r of memories) {
    const line = MEMORY_LINES[r.fact.event]?.(r, today);
    if (line && isFaithful(line, memories.map((m) => m.fact))) return { line, used: r };
  }
  return { line: opener, used: null };
}

export const praised = (npc: string): string =>
  ({ kovacs: 'Save it for the crew. But thanks.', dana: 'Thank you. I mean that.', soren: 'Most kind.', priya: 'The numbers did it. I just wrote them down.', linus: 'Ha! Tell Kovacs that.', maren: 'Huh. All right.', crew: 'Cheers, boss.' })[voiceOf(npc)];
export const reassured = (npc: string): string =>
  ({ kovacs: 'I’m not worried. I’m wet.', dana: 'Okay. I believe you, a bit.', soren: 'That does help, actually.', priya: 'Statistically, yes. Okay.', linus: 'Okay. Okay! Good.', maren: 'If you say so.', crew: 'Right. Thanks.' })[voiceOf(npc)];

export const promiseHeard = (npc: string): string =>
  ({ kovacs: 'You mean that, or is that the water talking?', dana: 'Say that again. Is that a promise?', soren: 'Shall I write that down?', priya: 'I’m going to need a date on that.', linus: 'Wait, really?', maren: 'I’ll believe it on the day.', crew: 'Do you mean that?' })[voiceOf(npc)];
export const promiseMeant = (npc: string, day: number): string =>
  npc === 'dana' ? `${weekdayName(day)}. I’m writing it on the board where everyone can see it.` : `${weekdayName(day)}. I’ll hold you to it.`;
export const promiseDropped = (npc: string): string => (npc === 'dana' ? 'Right. I figured.' : 'No harm. Forget it.');
