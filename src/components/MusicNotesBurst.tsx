import React, { useEffect, useState } from 'react';

export interface NoteParticle {
  id: string;
  x: number;
  y: number;
  symbol: string;
  angle: number;
  distance: number;
  color: string;
  size: number;
  delay: number;
}

export interface BurstEvent {
  id: string;
  x: number;
  y: number;
  particles: NoteParticle[];
}

const NOTE_SYMBOLS = ['🎵', '♪', '♫', '♬', '✦', '✧'];
const NOTE_COLORS = [
  '#C084FC', // purple-400
  '#A855F7', // purple-500
  '#EC4899', // pink-500
  '#38BDF8', // sky-400
  '#818CF8', // indigo-400
  '#F472B6', // pink-400
];

export function createBurstEvent(clientX: number, clientY: number, containerRect: DOMRect): BurstEvent {
  const x = Math.max(30, Math.min(containerRect.width - 30, clientX - containerRect.left));
  const y = Math.max(30, Math.min(containerRect.height - 30, clientY - containerRect.top));
  const id = `burst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  // Central badge + 5 radial particle notes/sparkles
  const particles: NoteParticle[] = [];
  const count = 6;
  for (let i = 0; i < count; i++) {
    const angle = (i * (360 / count) + Math.random() * 20 - 10) * (Math.PI / 180);
    const distance = 45 + Math.random() * 40;
    particles.push({
      id: `${id}-p-${i}`,
      x,
      y,
      symbol: NOTE_SYMBOLS[Math.floor(Math.random() * NOTE_SYMBOLS.length)],
      angle,
      distance,
      color: NOTE_COLORS[Math.floor(Math.random() * NOTE_COLORS.length)],
      size: 16 + Math.floor(Math.random() * 12),
      delay: Math.random() * 0.08,
    });
  }

  return { id, x, y, particles };
}

interface MusicNotesBurstProps {
  bursts: BurstEvent[];
  onBurstComplete?: (id: string) => void;
}

export const MusicNotesBurst: React.FC<MusicNotesBurstProps> = ({ bursts, onBurstComplete }) => {
  useEffect(() => {
    if (bursts.length === 0) return;
    const timers = bursts.map((b) =>
      window.setTimeout(() => {
        if (onBurstComplete) onBurstComplete(b.id);
      }, 950)
    );
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [bursts, onBurstComplete]);

  if (bursts.length === 0) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-40 overflow-hidden select-none">
      {bursts.map((burst) => (
        <div key={burst.id} className="relative h-full w-full">
          {/* Central Pulsing Note Badge */}
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center pointer-events-none"
            style={{
              left: burst.x,
              top: burst.y,
              animation: 'musicNotePop 0.85s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards',
            }}
          >
            <div className="relative flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-tr from-[#7C3AED] via-[#A855F7] to-[#EC4899] text-white shadow-[0_0_35px_rgba(168,85,247,0.85)] ring-2 ring-white/40">
              <span className="text-3xl filter drop-shadow-md">🎵</span>
              {/* Orbital Glow Ring */}
              <div className="absolute inset-0 rounded-full animate-ping opacity-30 bg-purple-400" />
            </div>
          </div>

          {/* Flying Radial Notes and Sparkles */}
          {burst.particles.map((p) => {
            const targetX = Math.cos(p.angle) * p.distance;
            const targetY = Math.sin(p.angle) * p.distance - 30; // float slightly upwards
            return (
              <div
                key={p.id}
                className="absolute font-bold pointer-events-none"
                style={{
                  left: burst.x,
                  top: burst.y,
                  color: p.color,
                  fontSize: `${p.size}px`,
                  animation: `flyingNote 0.9s cubic-bezier(0.25, 1, 0.5, 1) ${p.delay}s forwards`,
                  ['--tx' as string]: `${targetX}px`,
                  ['--ty' as string]: `${targetY}px`,
                  textShadow: `0 0 12px ${p.color}, 0 0 4px rgba(255,255,255,0.8)`,
                }}
              >
                {p.symbol}
              </div>
            );
          })}
        </div>
      ))}

      <style>{`
        @keyframes musicNotePop {
          0% {
            opacity: 0;
            transform: translate(-50%, -50%) scale(0.2) rotate(-15deg);
          }
          30% {
            opacity: 1;
            transform: translate(-50%, -50%) scale(1.25) rotate(5deg);
          }
          65% {
            opacity: 1;
            transform: translate(-50%, -50%) scale(1.05) rotate(0deg);
          }
          100% {
            opacity: 0;
            transform: translate(-50%, -65px) scale(0.7) rotate(10deg);
          }
        }

        @keyframes flyingNote {
          0% {
            opacity: 0;
            transform: translate(0, 0) scale(0.4) rotate(0deg);
          }
          25% {
            opacity: 1;
            transform: translate(calc(var(--tx) * 0.4), calc(var(--ty) * 0.4)) scale(1.2) rotate(15deg);
          }
          100% {
            opacity: 0;
            transform: translate(var(--tx), calc(var(--ty) - 45px)) scale(0.8) rotate(35deg);
          }
        }
      `}</style>
    </div>
  );
};
