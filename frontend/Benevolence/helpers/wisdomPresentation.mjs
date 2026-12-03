import { Language } from '../constants/languages.mjs';
import { isWisdomRevealComplete, millisecondsUntilNextUtcDay, wisdomIdentity } from './durableState.mjs';

export const RevealKind = Object.freeze({ FIRST: 'first', REPEAT: 'repeat' });
export const RevealPhase = Object.freeze({
  INTRO: 'intro',
  WAITING: 'waiting',
  DISSIPATING: 'dissipating',
  QUOTE: 'quote',
  AUTHOR: 'author',
  QUICK: 'quick',
  READY: 'ready',
});

export const revealTiming = Object.freeze({
  introLead: 220,
  character: 72,
  linePause: 180,
  fogDissipate: 2860,
  quoteFly: 1080,
  authorFade: 440,
  quickFade: 280,
  reducedFade: 140,
  vibration: 350,
});

export const classifyReveal = (reveal, identity) =>
  isWisdomRevealComplete(reveal, identity) ? RevealKind.REPEAT : RevealKind.FIRST;

export const updatePromptShowsFog = (pathname, wisdomState, reveal) => pathname === '/wisdom' &&
  (!wisdomState.wisdom || classifyReveal(
    reveal,
    wisdomIdentity(wisdomState.wisdom, wisdomState.fetchedUtcDay),
  ) === RevealKind.FIRST);

export const revealCanAdvance = ({ appState, imageReady, introComplete, isFocused, kind }) =>
  appState === 'active' && isFocused && imageReady && (kind === RevealKind.REPEAT || introComplete);

export const canCompleteVisibleReveal = ({
  appState,
  currentGeneration,
  generation,
  identityKey,
  currentIdentityKey,
  isFocused,
  phase,
}) => phase === RevealPhase.AUTHOR && appState === 'active' && isFocused &&
  generation === currentGeneration && identityKey === currentIdentityKey;

export const interactionsEnabled = phase => phase === RevealPhase.READY;

export const shouldSettleVibrate = ({ appState, isFocused, kind, reducedMotion, vibrated }) =>
  kind === RevealKind.FIRST && !reducedMotion && !vibrated && appState === 'active' && isFocused;

export const nextWisdomCountdown = (now = new Date()) => {
  const totalSeconds = Math.ceil(millisecondsUntilNextUtcDay(now) / 1000);
  return {
    hours: Math.floor(totalSeconds / 3600),
    minutes: Math.floor(totalSeconds / 60) % 60,
    seconds: totalSeconds % 60,
  };
};

export const progressiveLines = (language, count) => {
  const lines = language === Language.SERBIAN
    ? ['Добротољубље', 'Данашња Мудрост']
    : ['Benevolence', "Today's Wisdom"];
  const upperLength = Math.min(lines[0].length, count);
  const lowerLength = Math.min(lines[1].length, Math.max(0, count - lines[0].length));
  return {
    full: lines,
    visible: [lines[0].slice(0, upperLength), lines[1].slice(0, lowerLength)],
    total: lines[0].length + lines[1].length,
  };
};
export const currentLanguageFurtherReading = (items, language) => {
  const key = language === Language.SERBIAN ? 'serbian' : 'english';
  return (items ?? []).map(item => item?.[key]).filter(value => typeof value === 'string' && value.trim().length > 0);
};

export const isHttpUrl = value => {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};

export const categoryLabelKey = category => ({
  religious: 'categoryReligious',
  everyday: 'categoryEveryday',
  universal: 'categoryUniversal',
})[category] ?? 'categoryUnknown';

export const chooseRandomImage = ({ urls, random = Math.random }) => {
  const candidates = [...new Set(urls ?? [])];
  if (!candidates.length) return null;
  return candidates[Math.floor(random() * candidates.length)];
};
