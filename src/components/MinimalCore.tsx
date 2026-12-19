import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CORE_MORPH_DURATION_MS,
  MINIMAL_CORE_PALETTE,
  type CoreMotionMode,
} from '../modules/minimalCore';

export interface CoreGestureTransform {
  x: number;
  y: number;
  rotZ: number;
  zoom: number;
  active: boolean;
  pulseSeq: number;
  pointer: { x: number; y: number } | null;
}

interface MinimalCoreProps {
  mode: CoreMotionMode;
  audioLevel: number;
  compact: boolean;
  gestureTransform?: CoreGestureTransform | null;
  onClick: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  ariaLabel?: string;
}

interface Particle {
  angle: number;
  radiusFrac: number;
  speed: number;
  size: number;
  alpha: number;
  driftPhase: number;
  tint: 'cyan' | 'ice' | 'white';
}

const VIEW_SIZE = 600;
const CENTER = VIEW_SIZE / 2;

/**
 * Ambient orbital micro-particle field behind the holographic core.
 * Pure DPR-scaled 2D canvas, lightweight and GPU-friendly for desktop & mobile.
 */
function HologramParticleField({
  mode,
  audioLevel,
  hidden,
}: {
  mode: CoreMotionMode;
  audioLevel: number;
  hidden: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const audioRef = useRef(audioLevel);
  audioRef.current = audioLevel;

  useEffect(() => {
    if (hidden) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const count = width < 640 ? 48 : 84;
    const particles: Particle[] = Array.from({ length: count }, (_, i) => {
      const seed = (i * 9301 + 49297) % 233280;
      const r1 = seed / 233280;
      const r2 = ((seed * 7 + 13) % 233280) / 233280;
      const r3 = ((seed * 13 + 71) % 233280) / 233280;
      return {
        angle: r1 * Math.PI * 2,
        radiusFrac: 0.16 + Math.pow(r2, 0.8) * 0.44,
        speed: (r3 > 0.5 ? 1 : -1) * (0.0005 + r3 * 0.0014),
        size: 0.65 + r2 * 1.45,
        alpha: 0.16 + r3 * 0.48,
        driftPhase: r1 * Math.PI * 2,
        tint: i % 5 === 0 ? 'white' : i % 2 === 0 ? 'cyan' : 'ice',
      };
    });

    let rafId = 0;
    let lastTime = performance.now();

    const renderFrame = (now: number) => {
      const dt = Math.min(48, Math.max(8, now - lastTime));
      lastTime = now;
      const curMode = modeRef.current;
      const audio = audioRef.current;
      const isError = curMode === 'error';
      const speedMult =
        curMode === 'thinking'
          ? 2.8
          : curMode === 'listening'
            ? 1.5
            : curMode === 'speaking'
              ? 1.9 + audio * 2.2
              : 1;
      const alphaMult =
        curMode === 'listening'
          ? 1.32
          : curMode === 'speaking'
            ? 1.25 + audio * 0.45
            : 1;

      ctx.clearRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height / 2;
      const minDim = Math.min(width, height);
      const maxDim = Math.max(width, height);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (!prefersReduced) {
          p.angle += p.speed * speedMult * (dt / 16.67);
        }
        const radialWobble = Math.sin(now * 0.00055 + p.driftPhase) * 0.022;
        const speakingPush =
          curMode === 'speaking' ? Math.sin(now * 0.004 + p.driftPhase) * audio * 0.05 : 0;
        const r =
          minDim * (p.radiusFrac + radialWobble + speakingPush) +
          (maxDim - minDim) * (p.radiusFrac > 0.42 ? 0.14 : 0);

        const x = cx + Math.cos(p.angle) * r;
        const y = cy + Math.sin(p.angle) * r;

        const twinkle = 0.72 + Math.sin(now * 0.0018 + p.driftPhase * 3) * 0.28;
        const a = Math.min(0.85, p.alpha * twinkle * alphaMult);

        if (isError) {
          ctx.fillStyle = `rgba(224, 108, 117, ${a * 0.75})`;
        } else if (p.tint === 'white') {
          ctx.fillStyle = `rgba(240, 252, 255, ${a})`;
        } else if (p.tint === 'ice') {
          ctx.fillStyle = `rgba(140, 234, 255, ${a * 0.88})`;
        } else {
          ctx.fillStyle = `rgba(0, 212, 255, ${a * 0.82})`;
        }

        ctx.beginPath();
        ctx.arc(x, y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!prefersReduced) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    rafId = requestAnimationFrame(renderFrame);
    window.addEventListener('resize', resize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [hidden]);

  if (hidden) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-[5] pointer-events-none"
    />
  );
}

/**
 * Iconic Iron Man JARVIS Holographic Reactor Core
 * - Centered concentric transparent rings, mechanical stator segments, radial ticks,
 *   geometric optical lattice, traveling light pulses, refraction highlights, and
 *   subtle orbital particle depth.
 * - Zero text, zero labels, zero logos, zero menus on the core itself.
 * - Smoothly reacts to idle, listening, thinking, speaking, and error states.
 * - Morphs gracefully into a compact bottom-left badge whenever a 3D hologram opens.
 */
export function MinimalCore({
  mode,
  audioLevel,
  compact,
  gestureTransform = null,
  onClick,
  onContextMenu,
  ariaLabel = 'Interact with Jarvis voice core',
}: MinimalCoreProps) {
  const isError = mode === 'error';
  const isListening = mode === 'listening';
  const isSpeaking = mode === 'speaking';
  const isThinking = mode === 'thinking';

  // Subtle 3D perspective tilt tracking pointer on desktop (completely zero clutter)
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  useEffect(() => {
    if (compact) {
      setTilt({ rx: 0, ry: 0 });
      return;
    }
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const handleMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      setTilt({ rx: -ny * 7.5, ry: nx * 7.5 });
    };
    const handleLeave = () => setTilt({ rx: 0, ry: 0 });
    window.addEventListener('pointermove', handleMove, { passive: true });
    window.addEventListener('pointerleave', handleLeave);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerleave', handleLeave);
    };
  }, [compact]);

  const cyan = isError ? MINIMAL_CORE_PALETTE.softRedFlash : MINIMAL_CORE_PALETTE.cyanGlow;
  const blue = isError ? MINIMAL_CORE_PALETTE.softRedDim : MINIMAL_CORE_PALETTE.electricBlue;
  const deep = isError ? '#4d1f24' : MINIMAL_CORE_PALETTE.deepBlue;
  const ice = isError ? '#f2a2a8' : MINIMAL_CORE_PALETTE.iceBlue;
  const white = isError ? '#ffdce0' : MINIMAL_CORE_PALETTE.whiteHighlight;

  // Precompute crisp mechanical geometry once
  const geometry = useMemo(() => {
    const outerTicks: Array<{
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      kind: 'cardinal' | 'major' | 'minor';
    }> = [];
    for (let i = 0; i < 120; i++) {
      const a = (i / 120) * Math.PI * 2;
      const isCardinal = i % 30 === 0;
      const isMajor = i % 10 === 0;
      const isMid = i % 5 === 0;
      const rOut = 276;
      const rIn = isCardinal ? 248 : isMajor ? 256 : isMid ? 264 : 269;
      outerTicks.push({
        x1: CENTER + Math.cos(a) * rIn,
        y1: CENTER + Math.sin(a) * rIn,
        x2: CENTER + Math.cos(a) * rOut,
        y2: CENTER + Math.sin(a) * rOut,
        kind: isCardinal ? 'cardinal' : isMajor ? 'major' : 'minor',
      });
    }

    const turbineTeeth: Array<{ x1: number; y1: number; x2: number; y2: number; heavy: boolean }> = [];
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const heavy = i % 4 === 0;
      const rIn = heavy ? 164 : 172;
      const rOut = heavy ? 190 : 185;
      turbineTeeth.push({
        x1: CENTER + Math.cos(a) * rIn,
        y1: CENTER + Math.sin(a) * rIn,
        x2: CENTER + Math.cos(a) * rOut,
        y2: CENTER + Math.sin(a) * rOut,
        heavy,
      });
    }

    const radialSpokes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      radialSpokes.push({
        x1: CENTER + Math.cos(a) * 90,
        y1: CENTER + Math.sin(a) * 90,
        x2: CENTER + Math.cos(a) * 158,
        y2: CENTER + Math.sin(a) * 158,
      });
    }

    const irisBlades: Array<{ d: string }> = [];
    for (let i = 0; i < 12; i++) {
      const a0 = (i / 12) * Math.PI * 2;
      const a1 = a0 + 0.34;
      const x0 = CENTER + Math.cos(a0) * 44;
      const y0 = CENTER + Math.sin(a0) * 44;
      const x1 = CENTER + Math.cos(a1) * 76;
      const y1 = CENTER + Math.sin(a1) * 76;
      irisBlades.push({
        d: `M ${x0.toFixed(1)} ${y0.toFixed(1)} Q ${(CENTER + Math.cos(a0 + 0.22) * 66).toFixed(1)} ${(CENTER + Math.sin(a0 + 0.22) * 66).toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`,
      });
    }

    const hexPoints = (radius: number, rotationRad: number) =>
      Array.from({ length: 6 }, (_, i) => {
        const a = rotationRad + (i / 6) * Math.PI * 2;
        return `${(CENTER + Math.cos(a) * radius).toFixed(1)},${(CENTER + Math.sin(a) * radius).toFixed(1)}`;
      }).join(' ');

    const triPoints = (radius: number, rotationRad: number) =>
      Array.from({ length: 3 }, (_, i) => {
        const a = rotationRad + (i / 3) * Math.PI * 2;
        return `${(CENTER + Math.cos(a) * radius).toFixed(1)},${(CENTER + Math.sin(a) * radius).toFixed(1)}`;
      }).join(' ');

    const outerNodes = Array.from({ length: 6 }, (_, i) => {
      const a = (i / 6) * Math.PI * 2;
      return {
        x: CENTER + Math.cos(a) * 212,
        y: CENTER + Math.sin(a) * 212,
      };
    });

    const innerNodes = Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2;
      return {
        x: CENTER + Math.cos(a) * 116,
        y: CENTER + Math.sin(a) * 116,
      };
    });

    // Helper for crisp mechanical arc bracket paths
    const arcPath = (r: number, startDeg: number, endDeg: number) => {
      const s = ((startDeg - 90) * Math.PI) / 180;
      const e = ((endDeg - 90) * Math.PI) / 180;
      const x1 = CENTER + Math.cos(s) * r;
      const y1 = CENTER + Math.sin(s) * r;
      const x2 = CENTER + Math.cos(e) * r;
      const y2 = CENTER + Math.sin(e) * r;
      const large = endDeg - startDeg > 180 ? 1 : 0;
      return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
    };

    const statorSegments = [
      arcPath(236, 12, 62),
      arcPath(236, 82, 118),
      arcPath(236, 134, 174),
      arcPath(236, 198, 250),
      arcPath(236, 268, 302),
      arcPath(236, 318, 350),
    ];

    const refractionArcs = [
      arcPath(206, 0, 88),
      arcPath(206, 118, 212),
      arcPath(206, 238, 326),
    ];

    const acceleratorArcs = [
      arcPath(100, 10, 82),
      arcPath(100, 102, 168),
      arcPath(100, 190, 260),
      arcPath(100, 282, 348),
    ];

    return {
      outerTicks,
      turbineTeeth,
      radialSpokes,
      irisBlades,
      hexOuter: hexPoints(142, -Math.PI / 2),
      hexInner: hexPoints(142, -Math.PI / 6),
      triA: triPoints(124, -Math.PI / 2),
      triB: triPoints(124, Math.PI / 2),
      outerNodes,
      innerNodes,
      statorSegments,
      refractionArcs,
      acceleratorArcs,
    };
  }, []);

  const speakScale = isSpeaking ? 1 + Math.min(0.065, audioLevel * 0.12) : 1;
  const listenBrightness = isListening ? 1.24 : isSpeaking ? 1.15 + audioLevel * 0.2 : isThinking ? 1.1 : 1;

  // Dynamic rotation speeds driven strictly by live AI state
  const outerSpin = isThinking
    ? 'core-ring-med-cw'
    : isListening
      ? 'core-ring-med-cw'
      : 'core-ring-slow-cw';
  const midSpin = isThinking
    ? 'core-ring-fast-ccw'
    : isListening
      ? 'core-ring-med-ccw'
      : 'core-ring-slow-ccw';
  const innerSpin = isThinking
    ? 'core-ring-turbo-cw'
    : isListening
      ? 'core-ring-fast-cw'
      : 'core-ring-med-cw';
  const latticeSpin = isThinking
    ? 'core-ring-turbo-ccw'
    : isListening
      ? 'core-ring-fast-ccw'
      : 'core-ring-slow-ccw';
  const irisSpin = isThinking
    ? 'core-ring-fast-cw'
    : 'core-ring-slow-cw';

  const pulseClass = isThinking ? 'core-pulse-travel-fast' : 'core-pulse-travel';

  const stateAnimClass = isError
    ? 'core-error-sequence'
    : isThinking
      ? 'core-think-flicker'
      : isListening
        ? 'core-listen-pulse'
        : isSpeaking
          ? ''
          : 'core-idle-pulse';

  const haloClass = isListening ? 'core-halo-listen' : 'core-halo-idle';

  const gActive = Boolean(gestureTransform?.active && !compact);
  const gx = gActive ? gestureTransform!.x : 0;
  const gy = gActive ? gestureTransform!.y : 0;
  const gRot = gActive ? gestureTransform!.rotZ : 0;
  const gZoom = gActive ? gestureTransform!.zoom : 1;
  const gPointer = gActive ? gestureTransform!.pointer : null;
  const gesturePulseKey = gestureTransform?.pulseSeq ?? 0;

  const transitionStyle: React.CSSProperties = {
    transition: gActive
      ? `top ${CORE_MORPH_DURATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1), left ${CORE_MORPH_DURATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1), width ${CORE_MORPH_DURATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1), height ${CORE_MORPH_DURATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1), transform 180ms cubic-bezier(0.22, 1, 0.36, 1)`
      : `top ${CORE_MORPH_DURATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1), left ${CORE_MORPH_DURATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1), width ${CORE_MORPH_DURATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1), height ${CORE_MORPH_DURATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1), transform 650ms cubic-bezier(0.16, 1, 0.3, 1)`,
  };

  const fullSize = 'min(86vw, 80dvh, 560px)';

  return (
    <>
      <HologramParticleField mode={mode} audioLevel={audioLevel} hidden={compact} />

      {/* Subtle cyan fingertip reticle shown ONLY while steering with index finger */}
      {gPointer && (
        <span
          aria-hidden="true"
          style={{
            left: `${(gPointer.x * 100).toFixed(2)}%`,
            top: `${(gPointer.y * 100).toFixed(2)}%`,
            transform: 'translate(-50%, -50%)',
          }}
          className="fixed z-[28] w-5 h-5 rounded-full border border-[#00d4ff]/70 shadow-[0_0_12px_rgba(0,212,255,0.65)] pointer-events-none transition-[left,top] duration-75 ease-out"
        >
          <span className="absolute inset-[7px] rounded-full bg-[#e6fbff]" />
        </span>
      )}

      <button
        type="button"
        onClick={onClick}
        onContextMenu={onContextMenu}
        aria-label={ariaLabel}
        style={{
          ...transitionStyle,
          top: compact ? 'calc(100% - 42px)' : '50%',
          left: compact ? '44px' : '50%',
          width: compact ? '58px' : fullSize,
          height: compact ? '58px' : fullSize,
          transform: compact
            ? 'translate(-50%, -100%)'
            : `translate3d(calc(-50% + ${gx.toFixed(1)}px), calc(-50% + ${gy.toFixed(1)}px), 0) scale(${gZoom.toFixed(3)})`,
        }}
        className="fixed z-[25] flex items-center justify-center rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#00d4ff]/55 bg-transparent border-0 p-0"
      >
        {/* Multi-layer ambient cyan-blue energy refraction halo behind the reactor */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-[-18%] rounded-full ${haloClass}`}
          style={{
            background: isError
              ? 'radial-gradient(circle, rgba(224,108,117,0.28) 0%, rgba(127,51,58,0.12) 34%, rgba(1,4,9,0) 68%)'
              : isListening || gActive
                ? 'radial-gradient(circle, rgba(165,243,255,0.32) 0%, rgba(0,212,255,0.24) 24%, rgba(16,108,214,0.18) 46%, rgba(1,4,9,0) 70%)'
                : 'radial-gradient(circle, rgba(110,231,255,0.2) 0%, rgba(0,180,255,0.14) 26%, rgba(12,72,158,0.12) 48%, rgba(1,4,9,0) 70%)',
          }}
        />

        {/* Reactive energy burst ring triggered on pinch-select / confirm / mode switch */}
        {gesturePulseKey > 0 && !compact && (
          <span
            key={gesturePulseKey}
            aria-hidden="true"
            className="pointer-events-none absolute inset-[8%] rounded-full border border-[#8ceaff]/80 core-energy-wave"
          />
        )}

        {/* Subtle 3D depth container reacting smoothly to pointer, hand motion & speaking audio */}
        <div
          className={`relative w-full h-full flex items-center justify-center transition-transform duration-150 ease-out ${stateAnimClass}`}
          style={{
            transform: `perspective(1100px) rotateX(${(tilt.rx + (gActive ? -gy * 0.14 : 0)).toFixed(2)}deg) rotateY(${(tilt.ry + (gActive ? gx * 0.14 : 0)).toFixed(2)}deg) rotateZ(${gRot.toFixed(2)}deg) scale(${speakScale.toFixed(4)})`,
            filter: `brightness(${(listenBrightness + (gActive ? 0.12 : 0)).toFixed(2)})`,
          }}
        >
          <svg
            viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}
            className="w-full h-full overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <filter id="jr-glow-soft" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="3.2" result="b1" />
                <feMerge>
                  <feMergeNode in="b1" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>

              <filter id="jr-glow-intense" x="-60%" y="-60%" width="220%" height="220%">
                <feGaussianBlur stdDeviation="6.5" result="b1" />
                <feGaussianBlur stdDeviation="2.2" result="b2" />
                <feMerge>
                  <feMergeNode in="b1" />
                  <feMergeNode in="b2" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>

              <radialGradient id="jr-core-chamber" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity={isListening ? '1' : '0.95'} />
                <stop offset="16%" stopColor={white} stopOpacity={isListening ? '0.92' : '0.78'} />
                <stop offset="34%" stopColor={cyan} stopOpacity={isListening ? '0.58' : '0.42'} />
                <stop offset="62%" stopColor={blue} stopOpacity="0.18" />
                <stop offset="100%" stopColor={deep} stopOpacity="0" />
              </radialGradient>

              <radialGradient id="jr-refract-ring" cx="35%" cy="30%" r="70%">
                <stop offset="0%" stopColor={white} stopOpacity="0.24" />
                <stop offset="45%" stopColor={cyan} stopOpacity="0.08" />
                <stop offset="100%" stopColor={deep} stopOpacity="0.02" />
              </radialGradient>

              <linearGradient id="jr-sweep-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={white} stopOpacity="0.95" />
                <stop offset="45%" stopColor={cyan} stopOpacity="0.7" />
                <stop offset="100%" stopColor={blue} stopOpacity="0.15" />
              </linearGradient>
            </defs>

            {/* Speaking outward energy waves (staggered concentric cyan-white rings) */}
            {isSpeaking && !compact && (
              <g filter="url(#jr-glow-soft)">
                <circle
                  cx={CENTER}
                  cy={CENTER}
                  r="240"
                  fill="none"
                  stroke={ice}
                  strokeWidth={1.6 + audioLevel * 1.4}
                  className="core-energy-wave"
                />
                <circle
                  cx={CENTER}
                  cy={CENTER}
                  r="240"
                  fill="none"
                  stroke={cyan}
                  strokeWidth={1.2 + audioLevel * 1.1}
                  className="core-energy-wave-delay-1"
                />
                <circle
                  cx={CENTER}
                  cy={CENTER}
                  r="240"
                  fill="none"
                  stroke={white}
                  strokeWidth={0.9 + audioLevel * 0.8}
                  className="core-energy-wave-delay-2"
                />
              </g>
            )}

            {/* 1. Deep translucent glass refraction plate */}
            <circle
              cx={CENTER}
              cy={CENTER}
              r="224"
              fill="url(#jr-refract-ring)"
              stroke={blue}
              strokeOpacity="0.2"
              strokeWidth="0.75"
            />

            {/* 2. Faint outermost orbital hairline halo + compass crosshair */}
            <circle
              cx={CENTER}
              cy={CENTER}
              r="288"
              fill="none"
              stroke={blue}
              strokeOpacity="0.28"
              strokeWidth="0.7"
              strokeDasharray="2 9"
            />
            <g stroke={cyan} strokeOpacity="0.16" strokeWidth="0.7">
              <line x1={CENTER - 294} y1={CENTER} x2={CENTER - 246} y2={CENTER} />
              <line x1={CENTER + 246} y1={CENTER} x2={CENTER + 294} y2={CENTER} />
              <line x1={CENTER} y1={CENTER - 294} x2={CENTER} y2={CENTER - 246} />
              <line x1={CENTER} y1={CENTER + 246} x2={CENTER} y2={CENTER + 294} />
            </g>

            {/* 3. Precision 120-tick vernier radial dial */}
            <g className={outerSpin} style={{ transformOrigin: `${CENTER}px ${CENTER}px` }}>
              {geometry.outerTicks.map((t, i) => (
                <line
                  key={i}
                  x1={t.x1}
                  y1={t.y1}
                  x2={t.x2}
                  y2={t.y2}
                  stroke={t.kind === 'cardinal' ? white : t.kind === 'major' ? ice : blue}
                  strokeWidth={
                    t.kind === 'cardinal'
                      ? compact ? 3.2 : 1.7
                      : t.kind === 'major'
                        ? compact ? 2 : 1.05
                        : compact ? 1 : 0.55
                  }
                  strokeOpacity={
                    t.kind === 'cardinal' ? 0.88 : t.kind === 'major' ? 0.62 : 0.28
                  }
                />
              ))}
            </g>

            {/* 4. Outer machined stator ring + traveling light pulses */}
            <g
              className={midSpin}
              style={{ transformOrigin: `${CENTER}px ${CENTER}px` }}
              filter="url(#jr-glow-soft)"
            >
              {geometry.statorSegments.map((d, i) => (
                <path
                  key={i}
                  d={d}
                  fill="none"
                  stroke={cyan}
                  strokeWidth={compact ? 5.5 : 4.2}
                  strokeOpacity="0.62"
                  strokeLinecap="butt"
                />
              ))}
              {geometry.statorSegments.map((d, i) => (
                <path
                  key={`hi-${i}`}
                  d={d}
                  fill="none"
                  stroke={white}
                  strokeWidth={compact ? 1.8 : 1.05}
                  strokeOpacity="0.82"
                />
              ))}
            </g>

            {/* Traveling luminous pulse on r=226 rail */}
            <circle
              cx={CENTER}
              cy={CENTER}
              r="226"
              fill="none"
              stroke={blue}
              strokeOpacity="0.22"
              strokeWidth="0.9"
            />
            <circle
              cx={CENTER}
              cy={CENTER}
              r="226"
              fill="none"
              stroke="url(#jr-sweep-grad)"
              strokeWidth={compact ? 3 : 2.1}
              strokeDasharray="90 265 40 280"
              pathLength={1000}
              strokeLinecap="round"
              className={pulseClass}
              filter="url(#jr-glow-soft)"
            />

            {/* 5. Layered transparent holographic refraction ring (r=206) */}
            <g
              className={outerSpin}
              style={{
                transformOrigin: `${CENTER}px ${CENTER}px`,
                animationDuration: isThinking ? '9s' : isListening ? '16s' : '38s',
              }}
            >
              {geometry.refractionArcs.map((d, i) => (
                <path
                  key={i}
                  d={d}
                  fill="none"
                  stroke={ice}
                  strokeWidth={compact ? 3.2 : 1.6}
                  strokeOpacity="0.52"
                />
              ))}
              {geometry.outerNodes.map((n, i) => (
                <g key={i}>
                  <circle cx={n.x} cy={n.y} r="3.4" fill={cyan} fillOpacity="0.25" />
                  <circle cx={n.x} cy={n.y} r="1.5" fill={white} fillOpacity="0.92" />
                </g>
              ))}
            </g>

            {/* 6. Counter-rotating precision mechanical turbine teeth (r=164→190) */}
            <g className={midSpin} style={{ transformOrigin: `${CENTER}px ${CENTER}px` }}>
              <circle
                cx={CENTER}
                cy={CENTER}
                r="190"
                fill="none"
                stroke={blue}
                strokeOpacity="0.34"
                strokeWidth="0.8"
              />
              <circle
                cx={CENTER}
                cy={CENTER}
                r="164"
                fill="none"
                stroke={cyan}
                strokeOpacity="0.38"
                strokeWidth="0.9"
              />
              {geometry.turbineTeeth.map((t, i) => (
                <line
                  key={i}
                  x1={t.x1}
                  y1={t.y1}
                  x2={t.x2}
                  y2={t.y2}
                  stroke={t.heavy ? ice : cyan}
                  strokeWidth={t.heavy ? (compact ? 3.4 : 2.1) : (compact ? 1.4 : 0.85)}
                  strokeOpacity={t.heavy ? 0.72 : 0.34}
                />
              ))}
            </g>

            {/* Reverse traveling light pulse inside mid-track (r=158) */}
            <circle
              cx={CENTER}
              cy={CENTER}
              r="158"
              fill="none"
              stroke={cyan}
              strokeWidth={compact ? 2.5 : 1.65}
              strokeOpacity="0.72"
              strokeDasharray="64 210 26 200"
              pathLength={1000}
              strokeLinecap="round"
              className="core-pulse-travel-rev"
              filter="url(#jr-glow-soft)"
            />

            {/* 7. Radial structural filaments & holographic optical lattice (hex + inverted triangles) */}
            <g opacity={isThinking ? 0.86 : 0.56}>
              <g className={latticeSpin} style={{ transformOrigin: `${CENTER}px ${CENTER}px` }}>
                {geometry.radialSpokes.map((s, i) => (
                  <line
                    key={i}
                    x1={s.x1}
                    y1={s.y1}
                    x2={s.x2}
                    y2={s.y2}
                    stroke={i % 3 === 0 ? ice : blue}
                    strokeWidth={i % 3 === 0 ? '0.85' : '0.45'}
                    strokeOpacity={i % 3 === 0 ? 0.45 : 0.22}
                  />
                ))}
                <polygon
                  points={geometry.hexOuter}
                  fill="none"
                  stroke={cyan}
                  strokeWidth="0.9"
                  strokeOpacity="0.45"
                />
                <polygon
                  points={geometry.hexInner}
                  fill="none"
                  stroke={ice}
                  strokeWidth="0.65"
                  strokeOpacity="0.32"
                />
              </g>
              <g
                className={innerSpin}
                style={{ transformOrigin: `${CENTER}px ${CENTER}px` }}
                filter="url(#jr-glow-soft)"
              >
                <polygon
                  points={geometry.triA}
                  fill="none"
                  stroke={cyan}
                  strokeWidth="0.95"
                  strokeOpacity="0.48"
                />
                <polygon
                  points={geometry.triB}
                  fill="none"
                  stroke={white}
                  strokeWidth="0.7"
                  strokeOpacity="0.34"
                />
              </g>
            </g>

            {/* 8. Inner high-energy accelerator chamber ring (rotates fast when thinking) */}
            <g
              className={innerSpin}
              style={{ transformOrigin: `${CENTER}px ${CENTER}px` }}
              filter="url(#jr-glow-soft)"
            >
              <circle
                cx={CENTER}
                cy={CENTER}
                r="116"
                fill="none"
                stroke={blue}
                strokeOpacity="0.35"
                strokeWidth="0.8"
                strokeDasharray="3 5"
              />
              {geometry.acceleratorArcs.map((d, i) => (
                <path
                  key={i}
                  d={d}
                  fill="none"
                  stroke={cyan}
                  strokeWidth={compact ? 5.2 : 3.2}
                  strokeOpacity="0.88"
                  strokeLinecap="round"
                />
              ))}
              {geometry.acceleratorArcs.map((d, i) => (
                <path
                  key={`acc-hi-${i}`}
                  d={d}
                  fill="none"
                  stroke={white}
                  strokeWidth={compact ? 1.8 : 1.05}
                  strokeOpacity="0.95"
                  strokeLinecap="round"
                />
              ))}
              {geometry.innerNodes.map((n, i) => (
                <circle
                  key={i}
                  cx={n.x}
                  cy={n.y}
                  r={compact ? 2.4 : 1.7}
                  fill={white}
                  fillOpacity="0.9"
                />
              ))}
            </g>

            {/* 9. Delicate curved optical iris blades creating layered depth */}
            <g
              className={irisSpin}
              style={{ transformOrigin: `${CENTER}px ${CENTER}px` }}
            >
              {geometry.irisBlades.map((b, i) => (
                <path
                  key={i}
                  d={b.d}
                  fill="none"
                  stroke={i % 2 === 0 ? ice : cyan}
                  strokeWidth={compact ? 1.8 : 1.1}
                  strokeOpacity="0.52"
                />
              ))}
            </g>

            {/* 10. Inner luminous aperture & pure white-cyan singularity core */}
            <circle
              cx={CENTER}
              cy={CENTER}
              r="82"
              fill="url(#jr-core-chamber)"
              filter="url(#jr-glow-intense)"
            />
            <circle
              cx={CENTER}
              cy={CENTER}
              r="66"
              fill="none"
              stroke={ice}
              strokeWidth={compact ? 2.4 : 1.4}
              strokeOpacity="0.84"
              strokeDasharray="18 8 4 8"
              className={midSpin}
              style={{ transformOrigin: `${CENTER}px ${CENTER}px` }}
            />
            <circle
              cx={CENTER}
              cy={CENTER}
              r="42"
              fill="none"
              stroke={white}
              strokeWidth={compact ? 2.6 : 1.5}
              strokeOpacity={isListening ? '0.98' : '0.82'}
              filter="url(#jr-glow-soft)"
            />

            {/* Specular fine lens-refraction crosshair glint */}
            <g opacity={isListening ? 0.88 : 0.54} filter="url(#jr-glow-soft)">
              <line x1={CENTER - 54} y1={CENTER} x2={CENTER + 54} y2={CENTER} stroke={white} strokeWidth="0.7" />
              <line x1={CENTER} y1={CENTER - 54} x2={CENTER} y2={CENTER + 54} stroke={white} strokeWidth="0.7" />
            </g>

            {/* Luminous reactor heart */}
            <circle
              cx={CENTER}
              cy={CENTER}
              r={isListening ? 17 : 14}
              fill={cyan}
              fillOpacity={isListening ? '0.78' : '0.58'}
              filter="url(#jr-glow-intense)"
            />
            <circle
              cx={CENTER}
              cy={CENTER}
              r={isListening ? 9.5 : 8}
              fill={white}
              fillOpacity="0.98"
              filter="url(#jr-glow-soft)"
            />
          </svg>
        </div>
      </button>
    </>
  );
}
