/** Pieces used all over the interface. */
import { SPEC } from '../commands/gate.ts';
import type { Intent } from '../commands/types.ts';
import { button, css, div, el, flag, span, text } from './dom.ts';
import { icon, type IconName } from './icons.ts';

/** What an order costs to get wrong, in words a tired manager can use. */
export const LEVEL_WORD = { R0: '', R1: 'undo 5s', R2: 'costs', R3: 'sign' } as const;

export function act(name: IconName, label: string, go: () => void, o: { intent?: Intent; note?: string; hot?: boolean; paper?: boolean } = {}): HTMLButtonElement {
  const level = o.intent ? SPEC[o.intent].level : 'R0';
  const words = span('grow', label);
  if (o.note) words.appendChild(el('small', '', o.note));
  return button(`act${o.hot ? ' hot' : ''}${o.paper ? ' paper' : ''}`, [icon(name), words, LEVEL_WORD[level] && span(`lvl ${level}`, LEVEL_WORD[level])], go);
}

/** Portraits arrive once the store has had a chance to photograph people. */
const photos = new Map<string, string>();
const waiting = new Map<string, Set<HTMLElement>>();
export function setPhoto(id: string, url: string): void {
  photos.set(id, url);
  for (const node of waiting.get(id) ?? []) css(node, 'background-image', `url(${url})`), text(node, '');
  waiting.delete(id);
}
const TINTS = ['#3c5a6e', '#5a5470', '#4d6b57', '#7a5a45', '#3f6d73', '#6a4f5a'];
export function face(id: string, name: string, size: '' | 's' | 'm' = ''): HTMLElement {
  const node = div(`face ${size}`);
  const url = photos.get(id);
  if (url) css(node, 'background-image', `url(${url})`);
  else {
    text(node, name.slice(0, 1));
    let hash = 0;
    for (const c of id) hash = (hash * 31 + c.charCodeAt(0)) % 997;
    css(node, 'background-color', TINTS[hash % TINTS.length]);
    const set = waiting.get(id) ?? new Set();
    set.add(node);
    waiting.set(id, set);
  }
  return node;
}

export const moodIcon = (mood: number): IconName => (mood > 0.66 ? 'smile' : mood < 0.4 ? 'frown' : 'flat');
export const moodClass = (mood: number): string => (mood > 0.66 ? 'good' : mood < 0.4 ? 'bad' : 'warnc');
export function mood(): { el: HTMLElement; set: (v: number) => void } {
  const holder = span();
  const value = span('num');
  let shown = '';
  return {
    el: div('mood', holder, value),
    set: (v) => {
      const name = moodIcon(v);
      if (name !== shown) {
        shown = name;
        holder.textContent = '';
        holder.className = moodClass(v);
        holder.appendChild(icon(name));
      }
      text(value, `${Math.round(v * 100)}%`);
    },
  };
}

export function meter(label: string, tone = ''): { label: HTMLElement; el: HTMLElement; set: (share: number) => void } {
  const inner = span('fill');
  return {
    label: span('', label),
    el: div(`bar ${tone}`, inner),
    set: (share) => css(inner, 'transform', `scale(${Math.max(0.01, Math.min(1, share)).toFixed(3)}, 1)`),
  };
}

export { flag };
