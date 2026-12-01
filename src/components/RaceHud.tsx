import React from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Flame,
  Gamepad2,
  RotateCcw,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import { HudSnapshot } from '../game/RaceEngine';

interface RaceHudProps {
  hud: HudSnapshot;
  minimapPath: { x: number; y: number }[];
  roomCode: string | null;
  muted: boolean;
  touchEnabled: boolean;
  onResetPosition: () => void;
  onToggleMute: () => void;
  onToggleTouch: () => void;
  nametagContainerRef: React.RefObject<HTMLDivElement | null>;
}

export function formatRaceTime(ms: number): string {
  const safe = Math.max(0, Math.floor(ms));
  const minutes = Math.floor(safe / 60000);
  const seconds = Math.floor((safe % 60000) / 1000);
  const centis = Math.floor((safe % 1000) / 10);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

export const RaceHud: React.FC<RaceHudProps> = ({
  hud,
  minimapPath,
  roomCode,
  muted,
  touchEnabled,
  onResetPosition,
  onToggleMute,
  onToggleTouch,
  nametagContainerRef,
}) => {
  const svgPoints = minimapPath
    .map((pt) => `${(10 + pt.x * 80).toFixed(1)},${(10 + pt.y * 80).toFixed(1)}`)
    .join(' ');

  return (
    <div className="fixed inset-0 z-10 pointer-events-none">
      {/* 60-FPS Floating 3D-Projected Nametags Layer */}
      <div
        ref={nametagContainerRef}
        className="absolute inset-0 overflow-hidden pointer-events-none"
      />

      {/* Top Row: Rank/Lap/Time (Left) | Countdown/Alerts (Center) | Minimap + Actions (Right) */}
      <div className="flex items-start justify-between p-3 sm:p-5 gap-3">
        {/* Top-Left: Position, Lap, Timer */}
        <div className="bg-[#090c1a]/88 border border-white/12 rounded-xl px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center gap-4 sm:gap-5 shadow-lg">
          <div>
            <div className="text-[10px] sm:text-xs text-slate-400">Posisi</div>
            <div className="font-display text-xl sm:text-2xl font-bold text-white tabular-nums leading-tight">
              <span className="text-cyan-400">{hud.rank}</span>
              <span className="text-slate-500 text-base">/{hud.totalRacers}</span>
            </div>
          </div>

          <div className="w-px h-8 bg-white/10" />

          <div>
            <div className="text-[10px] sm:text-xs text-slate-400">Lap</div>
            <div className="font-display text-xl sm:text-2xl font-bold text-white tabular-nums leading-tight">
              {hud.lap}
              <span className="text-slate-500 text-base">/{hud.totalLaps}</span>
            </div>
          </div>

          <div className="hidden sm:block w-px h-8 bg-white/10" />

          <div className="hidden sm:block">
            <div className="text-xs text-slate-400">Waktu</div>
            <div className="font-mono-num text-lg font-bold text-slate-100 tabular-nums leading-tight">
              {formatRaceTime(hud.raceTimeMs)}
            </div>
          </div>
        </div>

        {/* Top-Center: Room Code & Warnings */}
        <div className="flex flex-col items-center gap-2">
          {roomCode && (
            <div className="bg-[#090c1a]/85 border border-white/12 rounded-lg px-3 py-1 text-[11px] sm:text-xs text-slate-300 font-mono-num">
              Room {roomCode}
            </div>
          )}

          {hud.wrongWay && (
            <div className="bg-red-600/90 border border-red-300/50 rounded-xl px-4 py-2 font-display text-base sm:text-xl font-bold text-white shadow-lg">
              ARAH SALAH! Putar Balik
            </div>
          )}
        </div>

        {/* Top-Right: Minimap & Action Buttons */}
        <div className="flex flex-col items-end gap-2">
          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={onResetPosition}
              title="Reset Posisi (R)"
              className="flex items-center gap-1.5 rounded-lg bg-[#090c1a]/88 hover:bg-[#141a35] border border-white/15 px-3 py-2 text-xs font-medium text-slate-100 transition-colors cursor-pointer min-h-[40px]"
            >
              <RotateCcw className="w-3.5 h-3.5 text-cyan-400" />
              <span className="hidden sm:inline">Reset</span>
            </button>

            <button
              type="button"
              onClick={onToggleTouch}
              title="Tampilkan/Sembunyikan Tombol Kontrol Layar"
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer min-h-[40px] ${
                touchEnabled
                  ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-300'
                  : 'bg-[#090c1a]/88 hover:bg-[#141a35] border-white/15 text-slate-200'
              }`}
            >
              <Gamepad2 className="w-4 h-4" />
              <span className="hidden sm:inline">Tombol</span>
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              title={muted ? 'Nyalakan Suara' : 'Matikan Suara'}
              className="flex items-center justify-center rounded-lg bg-[#090c1a]/88 hover:bg-[#141a35] border border-white/15 px-2.5 py-2 text-slate-200 transition-colors cursor-pointer min-h-[40px] min-w-[40px]"
            >
              {muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4 text-cyan-400" />}
            </button>
          </div>

          {/* Minimap Radar */}
          <div className="hidden sm:block bg-[#090c1a]/85 border border-white/12 rounded-xl p-2 shadow-lg">
            <svg viewBox="0 0 100 100" className="w-24 h-24">
              {svgPoints && (
                <polygon
                  points={svgPoints}
                  fill="none"
                  stroke="rgba(148, 163, 184, 0.45)"
                  strokeWidth="4.5"
                  strokeLinejoin="round"
                />
              )}
              {hud.minimapRacers.map((r) => (
                <circle
                  key={r.id}
                  cx={10 + r.x * 80}
                  cy={10 + r.y * 80}
                  r={r.isLocal ? 4.5 : 3.2}
                  fill={r.colorHex}
                  stroke="#ffffff"
                  strokeWidth={r.isLocal ? 1.4 : 0.7}
                />
              ))}
            </svg>
          </div>
        </div>
      </div>

      {/* Center Countdown Banner (3 - 2 - 1 - GO!) */}
      {hud.countdownText && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div
            className={`font-display font-bold tracking-tight drop-shadow-[0_6px_28px_rgba(6,182,212,0.55)] ${
              hud.countdownText === 'GO!'
                ? 'text-6xl sm:text-8xl text-cyan-300'
                : 'text-7xl sm:text-9xl text-white'
            }`}
          >
            {hud.countdownText}
          </div>
        </div>
      )}

      {/* Speedometer & Nitro Gauge */}
      <div
        className={`absolute bottom-4 sm:bottom-6 ${
          touchEnabled
            ? 'left-1/2 -translate-x-1/2'
            : 'right-4 sm:right-6'
        }`}
      >
        <div className="bg-[#090c1a]/90 border border-white/12 rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5 min-w-[205px] sm:min-w-[240px] shadow-xl">
          <div className="flex items-baseline justify-between gap-4">
            <div className="flex items-baseline gap-1.5">
              <span className="font-display text-3xl sm:text-4xl font-bold text-white tabular-nums">
                {hud.kmh}
              </span>
              <span className="text-xs font-semibold text-slate-400">KM/H</span>
            </div>

            <div className="text-xs font-semibold">
              {hud.turboActive ? (
                <span className="text-fuchsia-300">TURBO PAD</span>
              ) : hud.nitroActive ? (
                <span className="text-cyan-300">NITRO AKTIF</span>
              ) : hud.drifting ? (
                <span className="text-amber-300">DRIFT +NITRO</span>
              ) : (
                <span className="text-slate-400">NITRO</span>
              )}
            </div>
          </div>

          {/* Nitro Bar */}
          <div className="mt-2.5 h-2.5 w-full rounded-full bg-slate-800 overflow-hidden border border-white/10">
            <div
              className={`h-full transition-all duration-75 ${
                hud.nitroActive || hud.turboActive
                  ? 'bg-gradient-to-r from-cyan-300 via-sky-400 to-fuchsia-400'
                  : 'bg-gradient-to-r from-cyan-500 to-sky-400'
              }`}
              style={{ width: `${Math.min(100, Math.max(0, hud.nitro))}%` }}
            />
          </div>
        </div>
      </div>

      {/* Desktop Symbolic Key Legend (shown when on-screen buttons are hidden) */}
      {!touchEnabled && (
        <div className="hidden md:flex absolute bottom-5 left-1/2 -translate-x-1/2 bg-[#090c1a]/88 border border-white/12 rounded-xl px-4 py-2 text-xs text-slate-200 items-center gap-3.5 whitespace-nowrap shadow-lg">
          <span className="flex items-center gap-1">
            <ArrowUp className="w-3.5 h-3.5 text-emerald-400" />
            <span>W: Jalan</span>
          </span>
          <span className="flex items-center gap-1">
            <ArrowDown className="w-3.5 h-3.5 text-red-400" />
            <span>S: Rem</span>
          </span>
          <span className="flex items-center gap-1">
            <ArrowLeft className="w-3.5 h-3.5 text-cyan-400" />
            <span>A: Kiri</span>
          </span>
          <span className="flex items-center gap-1">
            <ArrowRight className="w-3.5 h-3.5 text-cyan-400" />
            <span>D: Kanan</span>
          </span>
          <span className="flex items-center gap-1">
            <Wind className="w-3.5 h-3.5 text-amber-400" />
            <span>Shift: Drift</span>
          </span>
          <span className="flex items-center gap-1">
            <Flame className="w-3.5 h-3.5 text-sky-400" />
            <span>Spasi: Nitro</span>
          </span>
          <span className="flex items-center gap-1">
            <RotateCcw className="w-3.5 h-3.5 text-slate-300" />
            <span>R: Reset</span>
          </span>
        </div>
      )}
    </div>
  );
};
