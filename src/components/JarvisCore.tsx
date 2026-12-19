import { useEffect, useRef } from 'react';
import type { JarvisVisualState } from '../types';

interface JarvisCoreProps {
  state: JarvisVisualState;
  audioLevel: number;
  onClick?: () => void;
}

export function JarvisCore({ state, audioLevel, onClick }: JarvisCoreProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<JarvisVisualState>(state);
  const levelRef = useRef<number>(audioLevel);

  stateRef.current = state;
  levelRef.current = audioLevel;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let animId = 0;
    let smoothedLevel = 0;
    let phase = 0;

    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const width = rect.width || 320;
      const height = rect.height || 320;

      if (
        canvas.width !== Math.round(width * dpr) ||
        canvas.height !== Math.round(height * dpr)
      ) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height / 2;
      const baseRadius = Math.min(width, height) * 0.36;
      const activeState = stateRef.current;
      const targetLevel = Math.max(0, Math.min(1, levelRef.current));

      smoothedLevel += (targetLevel - smoothedLevel) * 0.24;
      if (!prefersReducedMotion) {
        phase +=
          activeState === 'thinking'
            ? 0.068
            : activeState === 'speaking'
              ? 0.05
              : activeState === 'interrupted'
                ? 0.09
                : activeState === 'reconnecting'
                  ? 0.044
                  : activeState === 'unavailable'
                    ? 0.01
                    : activeState === 'listening'
                      ? 0.036
                      : 0.018;
      }

      const barCount = 72;
      const innerR = baseRadius * 0.96;

      for (let i = 0; i < barCount; i++) {
        const angle = (i / barCount) * Math.PI * 2 - Math.PI / 2;
        let energy = 0.08;

        if (activeState === 'listening') {
          const wave = Math.sin(angle * 4 + phase * 3.1) * 0.24 + 0.76;
          energy = 0.16 + Math.max(smoothedLevel, 0.08) * 0.92 * wave;
        } else if (activeState === 'speaking') {
          const harmonic =
            Math.sin(angle * 3 - phase * 2.7) * 0.32 +
            Math.cos(angle * 5 + phase * 2.2) * 0.26 +
            0.62;
          energy = 0.18 + Math.max(smoothedLevel, 0.16) * 0.85 * harmonic;
        } else if (activeState === 'thinking') {
          const sweep = Math.max(0, Math.sin(angle * 2 - phase * 3.6));
          energy = 0.12 + sweep * 0.46;
        } else if (activeState === 'interrupted') {
          const burst = Math.abs(Math.sin(angle * 6 + phase * 4));
          energy = 0.28 + burst * 0.38;
        } else if (activeState === 'reconnecting') {
          const pulse = Math.sin(phase * 2.2) * 0.5 + 0.5;
          const arc = Math.max(0, Math.sin(angle * 3 - phase * 2.8));
          energy = 0.08 + pulse * 0.14 + arc * 0.24;
        } else if (activeState === 'unavailable') {
          energy = 0.03 + (i % 4 === 0 ? 0.05 : 0);
        } else {
          // STANDBY
          const drift = Math.sin(angle * 3 + phase) * 0.5 + 0.5;
          energy = 0.05 + drift * 0.08 + smoothedLevel * 0.22;
        }

        const barLen = baseRadius * (0.045 + energy * 0.24);
        const x1 = cx + Math.cos(angle) * innerR;
        const y1 = cy + Math.sin(angle) * innerR;
        const x2 = cx + Math.cos(angle) * (innerR + barLen);
        const y2 = cy + Math.sin(angle) * (innerR + barLen);

        const alpha =
          activeState === 'listening'
            ? 0.48 + energy * 0.5
            : activeState === 'speaking'
              ? 0.46 + energy * 0.5
              : activeState === 'interrupted'
                ? 0.68 + energy * 0.3
                : activeState === 'reconnecting'
                  ? 0.32 + energy * 0.48
                  : activeState === 'unavailable'
                    ? 0.16 + energy * 0.14
                    : activeState === 'thinking'
                      ? 0.34 + energy * 0.46
                      : 0.2 + energy * 0.25;

        // Coordinated Age of Ultron metallic bronze / champagne gold / warm amber palette
        if (activeState === 'interrupted') {
          // Crisp copper-amber flare
          ctx.strokeStyle = `rgba(255, 169, 77, ${alpha})`;
        } else if (activeState === 'reconnecting') {
          // Warm amber recovery beacon
          ctx.strokeStyle = `rgba(245, 180, 72, ${alpha})`;
        } else if (activeState === 'unavailable') {
          // Muted dim rose-copper fault indicator
          ctx.strokeStyle = `rgba(196, 108, 92, ${alpha})`;
        } else if (activeState === 'listening') {
          // Luminous champagne gold
          ctx.strokeStyle = `rgba(246, 214, 138, ${alpha})`;
        } else if (activeState === 'thinking') {
          // Burnished antique bronze-gold sweep
          ctx.strokeStyle = `rgba(209, 154, 67, ${alpha})`;
        } else if (activeState === 'speaking') {
          // Warm amber-gold energy resonance
          ctx.strokeStyle = `rgba(235, 184, 92, ${alpha})`;
        } else {
          // Serene antique bronze standby
          ctx.strokeStyle = `rgba(186, 136, 62, ${alpha})`;
        }

        ctx.lineWidth = width < 220 ? 1.75 : 2.25;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      if (!prefersReducedMotion) {
        animId = requestAnimationFrame(render);
      }
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, []);

  const outerRingClass =
    state === 'thinking' ||
    state === 'speaking' ||
    state === 'interrupted' ||
    state === 'reconnecting'
      ? 'jarvis-ring-fast-cw'
      : 'jarvis-ring-cw';

  const innerRingClass =
    state === 'thinking' ||
    state === 'listening' ||
    state === 'interrupted' ||
    state === 'reconnecting'
      ? 'jarvis-ring-fast-ccw'
      : 'jarvis-ring-ccw';

  const glowStyle =
    state === 'interrupted'
      ? 'shadow-[0_0_110px_rgba(245,130,32,0.48)] bg-amber-600/18'
      : state === 'reconnecting'
        ? 'shadow-[0_0_96px_rgba(240,168,58,0.38)] bg-amber-500/14'
        : state === 'unavailable'
          ? 'shadow-[0_0_54px_rgba(168,84,68,0.28)] bg-[#8A4A3E]/12'
          : state === 'listening'
            ? 'shadow-[0_0_118px_rgba(242,202,118,0.42)] bg-[#E7C272]/15'
            : state === 'speaking'
              ? 'shadow-[0_0_112px_rgba(218,162,64,0.44)] bg-[#D99B38]/16'
              : state === 'thinking'
                ? 'shadow-[0_0_88px_rgba(184,124,42,0.36)] bg-[#B4782C]/14'
                : 'shadow-[0_0_68px_rgba(166,112,42,0.24)] bg-[#9C692A]/10';

  const outerCircleStroke =
    state === 'interrupted'
      ? 'rgba(255, 178, 86, 0.36)'
      : state === 'unavailable'
        ? 'rgba(196, 112, 96, 0.28)'
        : state === 'reconnecting'
          ? 'rgba(242, 182, 82, 0.32)'
          : state === 'listening'
            ? 'rgba(245, 214, 140, 0.32)'
            : 'rgba(196, 148, 72, 0.2)';

  const innerAccentStroke =
    state === 'interrupted'
      ? '#FFB057'
      : state === 'unavailable'
        ? '#C47060'
        : state === 'reconnecting'
          ? '#E9B14C'
          : state === 'listening'
            ? '#F3D28A'
            : state === 'thinking'
              ? '#C88D3E'
              : '#DFA84E';

  const svgShadow =
    state === 'interrupted'
      ? 'drop-shadow-[0_0_26px_rgba(255,158,64,0.46)]'
      : state === 'unavailable'
        ? 'drop-shadow-[0_0_16px_rgba(186,96,80,0.32)]'
        : state === 'listening'
          ? 'drop-shadow-[0_0_24px_rgba(244,209,130,0.42)]'
          : 'drop-shadow-[0_0_22px_rgba(209,149,54,0.38)]';

  const actionLabel =
    state === 'speaking'
      ? 'Tap to interrupt Jarvis'
      : state === 'listening'
        ? 'Jarvis is listening — tap to end session'
        : state === 'thinking'
          ? 'Jarvis is thinking'
          : state === 'reconnecting'
            ? 'Jarvis is reconnecting — tap to end session'
            : state === 'unavailable'
              ? 'Voice unavailable — tap to retry connection'
              : 'Tap to start live voice conversation with Jarvis';

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={actionLabel}
      className="group relative flex items-center justify-center rounded-full w-[min(74vw,310px)] h-[min(74vw,310px)] sm:w-[340px] sm:h-[340px] lg:w-[380px] lg:h-[380px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/80 focus-visible:ring-offset-8 focus-visible:ring-offset-[#070606] transition-transform duration-200 active:scale-[0.97] cursor-pointer"
    >
      {/* Ambient warm bronze/amber radial halo */}
      <div
        className={`pointer-events-none absolute inset-5 rounded-full blur-3xl transition-all duration-300 ${glowStyle}`}
      />

      {/* Subtle golden energy pulse ring */}
      <div
        className="pointer-events-none absolute inset-8 rounded-full border border-[#E6C174]/22 jarvis-energy-pulse"
        aria-hidden="true"
      />

      {/* Ripple rings for active listening & speaking */}
      {(state === 'listening' || state === 'speaking') && (
        <div
          className={`pointer-events-none absolute inset-3 rounded-full border jarvis-ripple-ring ${
            state === 'listening' ? 'border-[#F3D28A]/50' : 'border-[#D99B38]/45'
          }`}
        />
      )}

      {/* Brief copper-amber contraction flash on interruption */}
      {state === 'interrupted' && (
        <div className="pointer-events-none absolute inset-2 rounded-full border-2 border-[#FFB35C]/75 jarvis-interrupt-ring" />
      )}

      {/* Live audio-reactive radial golden bar visualizer */}
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 w-full h-full"
      />

      {/* Age of Ultron Metallic Golden-Bronze Holographic Core */}
      <svg
        viewBox="0 0 240 240"
        className={`pointer-events-none relative w-full h-full transition-[filter] duration-300 ${svgShadow}`}
        aria-hidden="true"
      >
        <defs>
          {/* Ambient warm amber corona */}
          <radialGradient id="jarvisGoldCorona" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FFF0C7" stopOpacity="0.95" />
            <stop offset="28%" stopColor="#E6B357" stopOpacity="0.72" />
            <stop offset="62%" stopColor="#A86B22" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#120D07" stopOpacity="0" />
          </radialGradient>

          {/* Outer metallic bronze-to-champagne bezel gradient */}
          <linearGradient id="jarvisBronzeArc" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={state === 'interrupted' ? '#FFE2B3' : '#F8E3AC'} />
            <stop offset="35%" stopColor={state === 'interrupted' ? '#F59A38' : '#D49A3F'} />
            <stop offset="72%" stopColor="#8C5920" />
            <stop offset="100%" stopColor="#E5BD6F" />
          </linearGradient>

          {/* Brushed 3D metallic bezel sheen */}
          <linearGradient id="jarvisMetallicBezel" x1="15%" y1="10%" x2="85%" y2="90%">
            <stop offset="0%" stopColor="#FBE8B8" />
            <stop offset="28%" stopColor="#B88234" />
            <stop offset="56%" stopColor="#4F3212" />
            <stop offset="82%" stopColor="#C9923C" />
            <stop offset="100%" stopColor="#F3D693" />
          </linearGradient>

          {/* 3D sculpted central bronze-gold sphere */}
          <radialGradient id="jarvisStone3D" cx="38%" cy="32%" r="65%">
            <stop offset="0%" stopColor="#FFF7DC" stopOpacity="1" />
            <stop offset="24%" stopColor="#F3D082" stopOpacity="0.96" />
            <stop offset="52%" stopColor="#C8872E" stopOpacity="0.92" />
            <stop offset="80%" stopColor="#724414" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#2A1706" stopOpacity="1" />
          </radialGradient>

          {/* Inner specular highlight for luxurious glass/metal depth */}
          <radialGradient id="jarvisSpecular" cx="42%" cy="30%" r="48%">
            <stop offset="0%" stopColor="#FFFBEF" stopOpacity="0.82" />
            <stop offset="45%" stopColor="#F7DBA0" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#C8872E" stopOpacity="0" />
          </radialGradient>

          {/* Subtle dark bronze cavity behind the nucleus */}
          <radialGradient id="jarvisChamber" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#3B230B" stopOpacity="0.88" />
            <stop offset="72%" stopColor="#160F08" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#090705" stopOpacity="0.96" />
          </radialGradient>
        </defs>

        {/* Outer calibrated hairline ring */}
        <circle
          cx="120"
          cy="120"
          r="102"
          fill="none"
          stroke={outerCircleStroke}
          strokeWidth="1"
        />

        {/* Rotating outer segmented metallic bronze arc */}
        <g className={outerRingClass}>
          <circle
            cx="120"
            cy="120"
            r="92"
            fill="none"
            stroke="url(#jarvisBronzeArc)"
            strokeWidth="2.4"
            strokeDasharray="68 24 18 24 92 28"
            strokeLinecap="round"
            opacity="0.92"
          />
          <circle
            cx="120"
            cy="120"
            r="83"
            fill="none"
            stroke="rgba(235, 198, 122, 0.34)"
            strokeWidth="1"
            strokeDasharray="3 9"
          />
        </g>

        {/* Counter-rotating inner antique gold ring */}
        <g className={innerRingClass}>
          <circle
            cx="120"
            cy="120"
            r="68"
            fill="none"
            stroke={innerAccentStroke}
            strokeWidth="2.6"
            strokeDasharray="46 32 14 32"
            strokeLinecap="round"
            opacity="0.92"
          />
          <circle
            cx="120"
            cy="120"
            r="56"
            fill="none"
            stroke="rgba(212, 154, 63, 0.4)"
            strokeWidth="1.2"
            strokeDasharray="24 14"
          />
        </g>

        {/* 3D Sculpted Metallic Golden-Bronze Core */}
        <g className="jarvis-core-breathe">
          {/* Warm amber corona */}
          <circle cx="120" cy="120" r="48" fill="url(#jarvisGoldCorona)" />

          {/* Dark metallic housing recess */}
          <circle
            cx="120"
            cy="120"
            r="35"
            fill="url(#jarvisChamber)"
            stroke="url(#jarvisMetallicBezel)"
            strokeWidth="2.2"
          />

          {/* Fine concentric antique-gold bezel ring */}
          <circle
            cx="120"
            cy="120"
            r="27"
            fill="none"
            stroke="rgba(248, 224, 165, 0.42)"
            strokeWidth="0.9"
            strokeDasharray="10 5"
          />

          {/* Three-dimensional metallic bronze-gold nucleus */}
          <circle
            cx="120"
            cy="120"
            r="19"
            fill="url(#jarvisStone3D)"
            stroke="rgba(255, 240, 200, 0.55)"
            strokeWidth="0.9"
            opacity={state === 'standby' ? 0.88 : 1}
          />

          {/* Champagne gold specular reflection */}
          <circle cx="120" cy="120" r="19" fill="url(#jarvisSpecular)" />

          {/* Crisp luminous inner spark */}
          <circle
            cx="118.5"
            cy="118.5"
            r={state === 'standby' ? 5.5 : 7}
            fill="#FFF7DE"
            opacity={state === 'standby' ? 0.82 : 0.96}
          />
        </g>
      </svg>
    </button>
  );
}
