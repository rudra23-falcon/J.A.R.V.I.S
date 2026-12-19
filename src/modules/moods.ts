/**
 * Section 14 — Adaptive Mood & Tone Engine
 * Adapts Jarvis's tone to the time of day, working pace, and subtle user cues:
 * - Morning: calm and formal
 * - Afternoon: clear, warm, grounded
 * - Evening: relaxed, allowing light dry humour
 * - Late night / fast pace: quicker and sharper
 * - Stressed or rushed: shorter, focused replies
 * - Unsure how user feels: light optional check-in ("you sound a bit off, want to talk?")
 * - Never overdoes it, never assumes, never fakes emotion.
 */

import { getLocalTimeSnapshot } from './timeAndWeather';

export type JarvisMoodProfile =
  | 'morning-calm'
  | 'night-sharp'
  | 'focused-brief'
  | 'relaxed-witty'
  | 'gentle-checkin'
  | 'balanced';

const STRESSED_RE =
  /\b(hurry|quick|asap|stressed|overwhelmed|rushed|busy|deadline|panic|frustrated|annoyed|ugh|deadline|urgent|fast|no time)\b/i;
const RELAXED_RE =
  /\b(chill|relax|relaxed|weekend|joke|funny|bored|hanging out|just chatting|good day|great day|happy)\b/i;
const AMBIGUOUS_LOW_RE =
  /\b(meh|whatever|i guess|don't know|idk|tired|exhausted|rough|long day|sigh|fine i suppose|okay i guess)\b/i;

export interface MoodAssessment {
  profile: JarvisMoodProfile;
  guidance: string;
}

export function assessJarvisMood(
  lastUserText: string,
  recentTurnTimestamps: number[]
): MoodAssessment {
  const { partOfDay } = getLocalTimeSnapshot();
  const now = Date.now();
  const recentCount = recentTurnTimestamps.filter((ts) => now - ts < 60_000).length;
  const workingFast = recentCount >= 4;

  if (STRESSED_RE.test(lastUserText)) {
    return {
      profile: 'focused-brief',
      guidance:
        'Mood cue: The user sounds stressed or rushed. Keep replies extra short, calm, and focused on getting the job done. Skip jokes.',
    };
  }

  if (AMBIGUOUS_LOW_RE.test(lastUserText)) {
    return {
      profile: 'gentle-checkin',
      guidance:
        'Mood cue: The user sounds slightly off or flat, though unclear why. Do not assume or overdo sympathy — optionally ask lightly once, e.g. "you sound a bit off, want to talk?" and stay grounded.',
    };
  }

  if (RELAXED_RE.test(lastUserText)) {
    return {
      profile: 'relaxed-witty',
      guidance:
        'Mood cue: The user sounds relaxed. Keep it warm with a light touch of dry British humour — never overdone.',
    };
  }

  if (partOfDay === 'morning') {
    return {
      profile: 'morning-calm',
      guidance:
        'Mood cue: Morning time. Keep your tone calm, clear, and gently formal.',
    };
  }

  if (partOfDay === 'night' || workingFast) {
    return {
      profile: 'night-sharp',
      guidance: workingFast
        ? 'Mood cue: Fast working pace. Be quicker, sharper, and concise.'
        : 'Mood cue: Late night. Keep your tone quicker, sharper, and easygoing — no fluff.',
    };
  }

  if (partOfDay === 'evening') {
    return {
      profile: 'relaxed-witty',
      guidance:
        'Mood cue: Evening. Calm, friendly tone with subtle dry humour where it fits.',
    };
  }

  return {
    profile: 'balanced',
    guidance:
      'Mood cue: Balanced, sharp, warm, and concise. Never fake emotion.',
  };
}
