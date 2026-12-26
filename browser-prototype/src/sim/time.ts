/**
 * Time model (spec section 2). One tick is one in-game minute.
 *
 * Tick 0 is Day 1, 04:00. Starting the business day at 04:00 keeps the restock
 * window, day shift and night shift contiguous inside a single 1,440-tick day,
 * so a sale at 01:30 AM belongs to the day whose night shift made it.
 */
export const TICKS_PER_DAY = 1440;
/** Real seconds per in-game minute at normal speed. Longer than the 0.75 in spec section 2: at that rate a stroll is a sprint and every shoe slides. */
export const TICK_SECONDS = 1.8;
export const RUN_DAYS = 90;

/** Offsets from 04:00, in minutes. */
export const OPEN_AT = 240; // 08:00
export const CLOSE_AT = 1080; // 22:00
const DAY_STARTS_AT = 240; // 04:00 as minutes past midnight

export type Phase = 'CLOSED_RESTOCK' | 'DAY_SHIFT' | 'NIGHT_SHIFT' | 'CLOSED_SKIP';
export type Act = 1 | 2 | 3;

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/** Day 1 is a Tuesday, which puts Day 54 on a Saturday rush. */
const DAY_ONE_WEEKDAY = 1;

export const dayOf = (tick: number): number => Math.floor(tick / TICKS_PER_DAY) + 1;

/** Minutes since 04:00. */
export const minuteOfDay = (tick: number): number => ((tick % TICKS_PER_DAY) + TICKS_PER_DAY) % TICKS_PER_DAY;

/** Minutes since midnight, for display. */
export const clockMinute = (tick: number): number => (minuteOfDay(tick) + DAY_STARTS_AT) % 1440;

export const weekdayIndex = (day: number): number => (day - 1 + DAY_ONE_WEEKDAY) % 7;
export const weekdayName = (day: number): Weekday => WEEKDAYS[weekdayIndex(day)];

export const actOf = (day: number): Act => (day <= 30 ? 1 : day <= 60 ? 2 : 3);

export function tickAt(day: number, hour: number, minute: number): number {
  const sinceMidnight = hour * 60 + minute;
  const sinceStart = (sinceMidnight - DAY_STARTS_AT + 1440) % 1440;
  return (day - 1) * TICKS_PER_DAY + sinceStart;
}

export function formatClock(tick: number): string {
  const m = clockMinute(tick);
  const h24 = Math.floor(m / 60);
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m % 60).padStart(2, '0')} ${h24 < 12 ? 'AM' : 'PM'}`;
}

/** First day strictly after `day` that falls on `weekday`. */
export function nextWeekday(day: number, weekday: Weekday): number {
  const target = WEEKDAYS.indexOf(weekday);
  for (let d = day + 1; d <= day + 7; d++) if (weekdayIndex(d) === target) return d;
  return day + 7;
}
