import type { FeedIcon, FeedTone, SimState } from '../sim/types.ts';
import type { IconName } from './icons.ts';

const dollars = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
export const money = (cents: number): string => `${cents < 0 ? '−' : ''}$${dollars.format(Math.abs(Math.round(cents / 100)))}`;
export const signed = (cents: number): string => `${cents < 0 ? '−' : '+'}$${dollars.format(Math.abs(Math.round(cents / 100)))}`;
export const count = (n: number): string => dollars.format(n);
export const percent = (share: number): string => (share > 0 && share < 0.005 ? 'under 1%' : `${Math.round(share * 100)}%`);
export const short = (cents: number): string => {
  const v = Math.abs(cents) / 100;
  const s = v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e4 ? `${Math.round(v / 1e3)}k` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}k` : `${Math.round(v)}`;
  return `${cents < 0 ? '−' : ''}$${s}`;
};
export function ago(ticks: number): string {
  if (ticks < 1) return 'now';
  if (ticks < 60) return `${ticks}m ago`;
  if (ticks < 1440) return `${Math.floor(ticks / 60)}h ago`;
  return `${Math.floor(ticks / 1440)}d ago`;
}
export const plural = (n: number, one: string, many = `${one}s`): string => `${count(n)} ${n === 1 ? one : many}`;
export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** How shoppers feel today: everyone who has left, plus everyone still walking around. */
export function satisfaction(s: SimState): number {
  let sum = s.day.satisfactionSum;
  let n = s.day.satisfactionCount;
  for (const x of s.shoppers) {
    if (x.state === 'outside') continue;
    sum += x.mood;
    n++;
  }
  return n > 0 ? sum / n : 0.3 + 0.55 * s.reputation.quality;
}

export const FEED_ICON: Record<FeedIcon, IconName> = {
  box: 'box',
  water: 'water',
  drone: 'drone',
  queue: 'queue',
  truck: 'truck',
  price: 'price',
  person: 'person',
  broom: 'broom',
  moon: 'moon',
  coin: 'coin',
  spark: 'spark',
  shield: 'shield',
  handshake: 'handshake',
  wrench: 'wrench',
};
export const TONE_CLASS: Record<FeedTone, string> = { info: 't-info', good: 't-good', warn: 't-warn', alert: 't-alert', pallas: 't-pallas', story: 't-story' };
