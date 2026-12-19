/**
 * Section 12 — Proactive Jarvis Nudge Engine
 * - Uses saved IndexedDB memory, current context, weather, and active stage object.
 * - Strictly ONE short line per nudge, AT MOST one nudge at a time.
 * - Never interrupts while the user is speaking.
 * - Never repeats the same suggestion twice.
 * - Supports "quiet mode" (off) and "normal mode" (on), persisted in localStorage.
 */

import type { HologramSubject, MemorySnapshot } from '../types';
import type { WeatherSnapshot } from './timeAndWeather';

const QUIET_KEY = 'jarvis-proactive-quiet-v1';
const SEEN_KEY = 'jarvis-proactive-seen-v1';

export interface ProactiveNudge {
  id: string;
  key: string;
  text: string;
  createdAt: number;
}

export function loadQuietMode(): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    return localStorage.getItem(QUIET_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveQuietMode(quiet: boolean) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(QUIET_KEY, String(quiet));
  } catch {
    // Ignore storage errors
  }
}

function loadSeenKeys(): Set<string> {
  if (typeof sessionStorage === 'undefined') return new Set();
  try {
    const raw = sessionStorage.getItem(SEEN_KEY);
    const arr = raw ? (JSON.parse(raw) as string[]) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function saveSeenKey(key: string) {
  if (typeof sessionStorage === 'undefined') return;
  try {
    const set = loadSeenKeys();
    set.add(key);
    sessionStorage.setItem(SEEN_KEY, JSON.stringify(Array.from(set).slice(-80)));
  } catch {
    // Ignore storage errors
  }
}

const STAGE_TIPS: Partial<Record<HologramSubject, { key: string; text: string }>> = {
  jet_engine: {
    key: 'tip:jet_engine',
    text: 'Tip: Ask me to walk through how this jet engine works step by step.',
  },
  circuit: {
    key: 'tip:circuit',
    text: 'Tip: Say "explain this circuit" and I’ll light up each part in order.',
  },
  engine: {
    key: 'tip:engine',
    text: 'Tip: Say "explode view" to pull the engine parts apart.',
  },
  earth: {
    key: 'tip:earth',
    text: 'Tip: Ask how far one city is from another to draw a travel arc.',
  },
  custom_glb: {
    key: 'tip:custom_glb',
    text: 'Tip: Enable gestures in Settings to pinch-zoom or rotate by hand.',
  },
};

export interface NudgeContext {
  quietMode: boolean;
  isUserSpeaking: boolean;
  isJarvisSpeaking: boolean;
  hologramSubject: HologramSubject;
  memory: MemorySnapshot | null;
  weather: WeatherSnapshot;
  sessionElapsedSec: number;
}

/**
 * Computes at most one fresh, non-repeating proactive nudge.
 * Returns null when quiet, busy speaking, or nothing genuinely useful applies.
 */
export function pickProactiveNudge(ctx: NudgeContext): ProactiveNudge | null {
  if (ctx.quietMode || ctx.isUserSpeaking || ctx.isJarvisSpeaking) {
    return null;
  }

  const seen = loadSeenKeys();

  const tryCandidate = (key: string, text: string): ProactiveNudge | null => {
    if (seen.has(key)) return null;
    saveSeenKey(key);
    return {
      id: `nudge-${Date.now()}`,
      key,
      text: text.trim().slice(0, 120),
      createdAt: Date.now(),
    };
  };

  // 1. Contextual tip about what's currently on stage
  const stageTip = STAGE_TIPS[ctx.hologramSubject];
  if (stageTip) {
    const nudge = tryCandidate(stageTip.key, stageTip.text);
    if (nudge) return nudge;
  }

  // 2. Live weather heads-up (only if genuinely fetched!)
  if (
    ctx.weather.status === 'ready' &&
    ctx.weather.condition &&
    /rain|drizzle|thunderstorm|snow/i.test(ctx.weather.condition)
  ) {
    const nudge = tryCandidate(
      `weather:${ctx.weather.condition}`,
      `Looks like ${ctx.weather.condition} outside (${ctx.weather.temperatureC}°C) — worth noting if you're heading out.`
    );
    if (nudge) return nudge;
  }

  // 3. Reminder / follow-up from saved memory (only after a calm few seconds)
  if (ctx.memory && ctx.sessionElapsedSec >= 8) {
    const reminderFact = ctx.memory.facts.find((f) =>
      /\b(remind|reminder|deadline|tomorrow|meeting|todo|project|follow up|build|finish)\b/i.test(
        f.text
      )
    );
    if (reminderFact) {
      const nudge = tryCandidate(
        `mem:${reminderFact.id}`,
        `From last time: "${reminderFact.text.slice(0, 72)}" — want to pick that up?`
      );
      if (nudge) return nudge;
    }

    const lastConv = ctx.memory.conversations[0];
    if (lastConv && lastConv.turns.length > 0 && ctx.sessionElapsedSec >= 18) {
      const hoursAgo = (Date.now() - lastConv.endedAt) / 3600000;
      if (hoursAgo >= 0.25 && lastConv.title && lastConv.title !== 'Conversation') {
        const nudge = tryCandidate(
          `conv:${lastConv.id}`,
          `Quick follow-up on "${lastConv.title.slice(0, 56)}" — still on your mind, Sir?`
        );
        if (nudge) return nudge;
      }
    }
  }

  return null;
}
