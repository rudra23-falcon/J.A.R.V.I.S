/**
 * Central Holographic JARVIS Reactor Core Specification
 * Classic Iron Man JARVIS electric-blue palette on near-black canvas,
 * zero text, logo, or UI clutter on the core itself.
 */

export const MINIMAL_CORE_PALETTE = {
  background: '#010409',
  midnightNavy: '#020B18',
  deepBlue: '#0068B5',
  electricBlue: '#00A6FF',
  cyanGlow: '#00CFFF',
  iceBlue: '#A8E8FF',
  whiteHighlight: '#EAFBFF',
  softRedFlash: '#e06c75',
  softRedDim: '#7f333a',
} as const;

export type CoreMotionMode =
  | 'idle'
  | 'listening'
  | 'speaking'
  | 'thinking'
  | 'error';

export function resolveCoreMotionMode(
  visualState: string,
  hasFailure: boolean
): CoreMotionMode {
  if (hasFailure || visualState === 'unavailable') return 'error';
  if (visualState === 'listening') return 'listening';
  if (visualState === 'speaking' || visualState === 'interrupted') return 'speaking';
  if (visualState === 'thinking' || visualState === 'reconnecting') return 'thinking';
  return 'idle';
}

export const CORE_MORPH_DURATION_MS = 950;
