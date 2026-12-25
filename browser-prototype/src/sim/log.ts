import type { ZoneId } from './layout.ts';
import type { FeedIcon, FeedTone, SimState, SpeechKind, StaffId } from './types.ts';

const FEED_LIMIT = 60;
const SPEECH_LIMIT = 24;
/** The same headline from the same place inside this many minutes replaces the old one. */
const SAME_NEWS = 120;

export function feed(
  state: SimState,
  tone: FeedTone,
  icon: FeedIcon,
  title: string,
  detail = '',
  zone: ZoneId | null = null,
): void {
  const old = state.feed.findIndex((f) => f.title === title && f.zone === zone && state.tick - f.tick < SAME_NEWS);
  if (old >= 0) state.feed.splice(old, 1);
  state.feed.push({ id: ++state.ids.feed, tick: state.tick, tone, icon, title, detail, zone });
  if (state.feed.length > FEED_LIMIT) state.feed.splice(0, state.feed.length - FEED_LIMIT);
}

export function say(state: SimState, who: StaffId, kind: SpeechKind, text: string): void {
  state.speech.push({ id: ++state.ids.speech, tick: state.tick, who, kind, text });
  if (state.speech.length > SPEECH_LIMIT) state.speech.splice(0, state.speech.length - SPEECH_LIMIT);
}
