/** What the e-paper says today: shelf prices, a roster that somebody has had to correct by hand, and what is pinned under it. */
import { CATALOG } from '../sim/catalog.ts';
import { shelfPrice } from '../sim/economy.ts';
import { dayOf, formatClock, tickAt, TICKS_PER_DAY, weekdayName } from '../sim/time.ts';
import type { SimState } from '../sim/types.ts';
import type { PaperState, PrintShop } from './signs.ts';

const BOARD_FIRST = ['kovacs', 'dana', 'soren', 'priya', 'linus', 'maren', 'idris', 'tove', 'bram', 'hana', 'yusuf', 'oskar'];

/** What came of the afternoon Dana asked for. It is on the staff board by the time the doors open. */
function pinned(s: SimState): PaperState['pinned'] {
  if (s.scenario !== 'day-one' || s.tick < tickAt(2, 7, 30)) return 'none';
  const p = s.commitments.find((c) => c.npc === 'dana' && c.kind === 'TIME_OFF');
  return p?.status === 'KEPT' ? 'drawing' : p?.status === 'BROKEN' ? 'pin' : 'none';
}

export class PaperTrail {
  private last = '';
  private readonly shop: PrintShop;

  constructor(shop: PrintShop) {
    this.shop = shop;
  }

  update(s: SimState): void {
    const day = dayOf(s.tick);
    const dana = s.staff.find((p) => p.id === 'dana');
    const pin = pinned(s);
    const key = `${pin}|${day}|${Object.values(s.priceMultiplier).join()}|${s.staff.filter((p) => p.leftOnDay).length}|${dana?.hours}`;
    if (key === this.last) return;
    this.last = key;
    const start = (day - 1) * TICKS_PER_DAY;
    const cut = dana !== undefined && dana.hours < dana.baseHours;
    this.shop.paper.print({
      price: (sku) => shelfPrice(s, sku),
      was: (sku) => CATALOG[sku].refPrice,
      day: `${weekdayName(day)}, Day ${day}`,
      // Day 1 is the thirteenth. Somebody in the 28 m² home keeps the calendar up.
      date: { weekday: weekdayName(day), number: ((day + 11) % 31) + 1 },
      pinned: pin,
      roster: BOARD_FIRST.flatMap((id) => {
        const p = s.staff.find((q) => q.id === id);
        if (!p) return [];
        const end = start + p.shiftStart + p.hours * 60;
        return [{ name: p.name, role: p.title, until: `${formatClock(start + p.shiftStart).replace(':00', '')} – ${formatClock(end).replace(':00', '')}`, off: p.leftOnDay > 0 }];
      }),
      correction: cut ? 'Dana is OFF Fridays now. Ask who decided.' : s.scenario === 'day-one' ? 'First day! Doors at 8. Breathe.' : 'Board is wrong again. See Kovacs.',
    });
  }
}
