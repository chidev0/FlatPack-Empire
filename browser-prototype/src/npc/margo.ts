/**
 * MARGO, the store's half-broken operations assistant.
 *
 * GLITCHED lets stale data slip out and corrects it in the open. CORPORATE is
 * polished and always finds the asset worth saving. CREW_PATCHED sounds like the
 * people who rewired her. Same facts, three sets of priorities.
 */
import { netOf } from '../sim/economy.ts';
import { flooding } from '../sim/incidents.ts';
import { onHand } from '../sim/inventory.ts';
import { headcount } from '../sim/staff.ts';
import { isLive } from '../sim/tasks.ts';
import { dayOf, minuteOfDay } from '../sim/time.ts';
import type { MargoPersona, SimState } from '../sim/types.ts';

export interface MargoLine {
  key: string;
  text: string;
  tone: 'calm' | 'warn' | 'alert';
}
type Voices = Record<MargoPersona, string>;
interface Rule {
  key: string;
  tone: MargoLine['tone'];
  when: (s: SimState) => boolean;
  say: (s: SimState) => Voices;
}

const low = (s: SimState): number => onHand(s, 'BAY1_LOW', 'BIRCH-PALLET');
const longest = (s: SimState) => [...s.lanes].filter((l) => l.open).sort((a, b) => b.queue.size() - a.queue.size())[0];

const RULES: readonly Rule[] = [
  {
    key: 'flood-open',
    tone: 'alert',
    when: (s) => flooding(s) && !s.closed.BAY_1,
    say: (s) => ({
      GLITCHED: 'Bay One is dry. Last verified … yesterday. Updating. Bay One is not dry.',
      CORPORATE: `Prioritize the birch. I’ve highlighted the highest-value pallet. ${low(s)} remain at risk.`,
      CREW_PATCHED: 'People first, then pallets. Kovacs is working alone down there. Who can you spare?',
    }),
  },
  {
    key: 'flood-valve',
    tone: 'warn',
    when: (s) => flooding(s) && s.flood !== null && !s.flood.isolated,
    say: () => ({
      GLITCHED: 'Valve status: open. Valve status: opening. Somebody is walking to the valve.',
      CORPORATE: 'Evacuation logged. Lost footfall is being estimated for your convenience.',
      CREW_PATCHED: 'Everyone’s moving. Valve first, then the bottom row.',
    }),
  },
  {
    key: 'flood-lift',
    tone: 'warn',
    when: (s) => flooding(s) && s.tasks.some((t) => isLive(t) && t.kind === 'MOVE_STOCK'),
    say: (s) => ({
      GLITCHED: `${s.flood?.lifted ?? 0} pallets up. Or ${(s.flood?.lifted ?? 0) + 1}. I am counting the same one twice.`,
      CORPORATE: `Recovery rate is acceptable. ${low(s)} units of birch remain exposed.`,
      CREW_PATCHED: `${s.flood?.lifted ?? 0} up, ${low(s)} to go. Let them work.`,
    }),
  },
  {
    key: 'flood-idle',
    tone: 'warn',
    when: (s) => flooding(s) && low(s) > 0,
    say: (s) => ({
      GLITCHED: `Water is off. Birch is … still on the floor. ${low(s)}. I checked this one.`,
      CORPORATE: 'The water is contained. The inventory is not. I recommend the upper racks.',
      CREW_PATCHED: `Valve’s shut. ${low(s)} pallets still sitting in it, though.`,
    }),
  },
  {
    key: 'flood-done',
    tone: 'calm',
    when: (s) => s.flood !== null && s.flood.resolvedAt > 0 && s.tick - s.flood.resolvedAt < 40,
    say: (s) => ({
      GLITCHED: 'Bay One is dry. Verified. Verified again.',
      CORPORATE: `Net birch recovered: ${s.flood?.lifted ?? 0}. Your sentiment has been noted.`,
      CREW_PATCHED: s.flood?.slips ? 'Bay’s dry. Somebody went home sore, though. Call them.' : 'Bay’s dry and nobody’s hurt. Buy them lunch.',
    }),
  },
  {
    key: 'claim-out',
    tone: 'alert',
    when: (s) => s.claims.some((c) => c.discoveredAt > 0 && s.tick - c.discoveredAt < 180),
    say: () => ({
      GLITCHED: 'Trust index: recalculating. Recalculating. I would not look at it today.',
      CORPORATE: 'A messaging variance has been detected. Legal suggests the word “aspirational.”',
      CREW_PATCHED: 'They know. Dana’s taking the questions. She shouldn’t have to.',
    }),
  },
  {
    key: 'walkout',
    tone: 'alert',
    when: (s) => s.spine.walkoutRisk,
    say: (s) => ({
      GLITCHED: `Staff on site: ${headcount(s)}. Staff staying: query failed.`,
      CORPORATE: 'Attrition risk is elevated. Replacement units are available from Pallas.',
      CREW_PATCHED: 'They’re in the staff room with the door shut. Go in. Listen first.',
    }),
  },
  {
    key: 'offer',
    tone: 'warn',
    when: (s) => s.spine.offer === 'open',
    say: () => ({
      GLITCHED: 'One new contract. I used to know this letterhead.',
      CORPORATE: 'The Pallas offer is efficient. I have taken the liberty of finding your pen.',
      CREW_PATCHED: 'Half the debt gone. Ask what the other half costs.',
    }),
  },
  {
    key: 'cash',
    tone: 'alert',
    when: (s) => s.money.cash < 0,
    say: (s) => ({
      GLITCHED: `Cash on hand: minus. ${7 - s.money.negativeDays} days until the word I am not supposed to say.`,
      CORPORATE: 'Liquidity is below target. Labor remains your largest adjustable cost.',
      CREW_PATCHED: 'We’re in the red. Nobody’s leaving over one bad week. Fix the shelves first.',
    }),
  },
  {
    key: 'queue',
    tone: 'warn',
    when: (s) => s.lanes.some((l) => l.longQueue),
    say: (s) => {
      const l = longest(s);
      return {
        GLITCHED: `Checkout ${l?.id} has ${l?.queue.size()} people. Checkout ${l?.id} has had ${l?.queue.size()} people for … some time.`,
        CORPORATE: `Checkout ${l?.id} is losing revenue by the minute. Automation would not need a break.`,
        CREW_PATCHED: `Line at ${l?.id} isn’t moving. Soren could open another one if you ask.`,
      };
    },
  },
  {
    key: 'staging',
    tone: 'warn',
    when: (s) => s.asks.some((a) => a.kind === 'STAGING' && !a.answer),
    say: () => ({
      GLITCHED: 'Staging lanes: twelve of twelve. Thirteen of twelve. I am going to count again.',
      CORPORATE: 'A stationary truck is a rented wall. Public space, on the other hand, is free.',
      CREW_PATCHED: 'Kovacs is out of floor. He needs a yes or a no, not a think.',
    }),
  },
  {
    key: 'drones',
    tone: 'warn',
    when: (s) => s.drones !== null,
    say: (s) => ({
      GLITCHED: `Two birds outside Dock ${s.drones?.dock}. Not birds. Updating.`,
      CORPORATE: 'Friendly partner devices are observing your inventory levels.',
      CREW_PATCHED: `Pallas drones at Dock ${s.drones?.dock}. Shut the door and they’ve got nothing to film.`,
    }),
  },
  {
    key: 'night',
    tone: 'warn',
    when: (s) => s.night.open,
    say: () => ({
      GLITCHED: 'The store is closed. The store is … warmer than closed.',
      CORPORATE: 'I am required to note that I am not noting this.',
      CREW_PATCHED: 'Lamps on, voices down. I’ll watch the street.',
    }),
  },
  {
    key: 'stockout',
    tone: 'warn',
    when: (s) => s.day.stockoutSkus.length > 0,
    say: (s) => ({
      GLITCHED: `${s.day.stockoutSkus[0]} in stock: 0. In my memory: 96.`,
      CORPORATE: `${s.day.stockoutSkus[0]} is unavailable. Every empty shelf is a customer for someone else.`,
      CREW_PATCHED: `We’re out of ${s.day.stockoutSkus[0]}. Priya’s looking at the reserve.`,
    }),
  },
];

const QUIET: readonly Voices[] = [
  {
    GLITCHED: 'All systems nominal. Two systems nominal. One system.',
    CORPORATE: 'Floor productivity is within tolerance. Consider a smaller tolerance.',
    CREW_PATCHED: 'Quiet floor. Good time to ask somebody how they’re doing.',
  },
  {
    GLITCHED: 'It is a warm day in 2063. Correction. It is raining, and it is not.',
    CORPORATE: 'Shoppers who sit down spend 14 percent more. Shoppers who nap spend nothing.',
    CREW_PATCHED: 'Someone fixed the kettle again. Third repair. Still going.',
  },
  {
    GLITCHED: 'Ilse is in the office. Ilse was in the office.',
    CORPORATE: 'Ninety days is a generous runway. Pallas would have used thirty.',
    CREW_PATCHED: 'Priya found a desk with all three boxes and is telling everyone.',
  },
];

export function margoLine(s: SimState): MargoLine {
  const rule = RULES.find((r) => r.when(s));
  if (rule) return { key: rule.key, tone: rule.tone, text: rule.say(s)[s.margo] };
  const slot = Math.floor(minuteOfDay(s.tick) / 90) + dayOf(s.tick);
  const last = s.money.history.at(-1);
  if (slot % 4 === 3 && last) {
    const up = netOf(last) >= 0;
    return {
      key: `money-${dayOf(s.tick)}`,
      tone: 'calm',
      text: {
        GLITCHED: up ? 'Yesterday we made money. I kept the receipt somewhere.' : 'Yesterday we made … less than money.',
        CORPORATE: up ? 'Yesterday was profitable. Repeat it, with fewer people.' : 'Yesterday lost money. I have a list of people-shaped savings.',
        CREW_PATCHED: up ? 'Good day yesterday. The crew noticed you noticed.' : 'Rough day yesterday. Nobody’s fault. Mostly the weather.',
      }[s.margo],
    };
  }
  return { key: `quiet-${slot % QUIET.length}`, tone: 'calm', text: QUIET[slot % QUIET.length][s.margo] };
}

/** False once the thing a line was about is over. */
export function stillTrue(key: string, s: SimState): boolean {
  const rule = RULES.find((r) => r.key === key);
  return !rule || rule.when(s);
}

export const PERSONA_LABEL: Record<MargoPersona, string> = { GLITCHED: 'Glitched', CORPORATE: 'Corporate', CREW_PATCHED: 'Crew-patched' };
