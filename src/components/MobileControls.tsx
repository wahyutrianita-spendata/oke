import React from 'react';
import {
  ArrowBigDown,
  ArrowBigLeft,
  ArrowBigRight,
  ArrowBigUp,
  Flame,
  Gauge,
  RotateCcw,
  Wind,
} from 'lucide-react';
import { CarInput } from '../game/physics';

interface MobileControlsProps {
  activeInput: CarInput;
  autoGas: boolean;
  onToggleAutoGas: () => void;
  onInputChange: (partial: Partial<CarInput>) => void;
  onResetPosition: () => void;
}

type ControlKey = keyof CarInput;

export const MobileControls: React.FC<MobileControlsProps> = ({
  activeInput,
  autoGas,
  onToggleAutoGas,
  onInputChange,
  onResetPosition,
}) => {
  const bindHold = (key: ControlKey) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable
      }
      onInputChange({ [key]: true });
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
      onInputChange({ [key]: false });
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      onInputChange({ [key]: false });
    },
    onLostPointerCapture: () => {
      onInputChange({ [key]: false });
    },
    onMouseDown: (e: React.MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
    },
    onContextMenu: (e: React.MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
    },
  });

  return (
    <div className="fixed inset-x-0 bottom-0 z-20 pointer-events-none flex items-end justify-between p-3 sm:p-5 pb-4 sm:pb-5 select-none touch-none">
      {/* Left Side: Belok Kiri & Belok Kanan */}
      <div className="pointer-events-auto flex items-center gap-2.5 sm:gap-3 touch-none">
        <button
          type="button"
          {...bindHold('left')}
          aria-label="Belok Kiri"
          className={`w-[74px] h-[74px] sm:w-[84px] sm:h-[84px] rounded-2xl border flex flex-col items-center justify-center gap-0.5 transition-transform cursor-pointer touch-none ${
            activeInput.left
              ? 'bg-cyan-500/45 border-cyan-300 text-white scale-95 shadow-[0_0_18px_rgba(34,211,238,0.45)]'
              : 'bg-[#0b0e1d]/88 hover:bg-[#141a35] border-white/20 text-slate-100'
          }`}
        >
          <ArrowBigLeft className="w-8 h-8 sm:w-9 sm:h-9 fill-current pointer-events-none" />
          <span className="font-display text-[10px] sm:text-[11px] font-bold tracking-wide leading-none pointer-events-none">
            KIRI
          </span>
          <span className="hidden md:inline text-[9px] text-slate-400 leading-none pointer-events-none">
            A / ◀
          </span>
        </button>

        <button
          type="button"
          {...bindHold('right')}
          aria-label="Belok Kanan"
          className={`w-[74px] h-[74px] sm:w-[84px] sm:h-[84px] rounded-2xl border flex flex-col items-center justify-center gap-0.5 transition-transform cursor-pointer touch-none ${
            activeInput.right
              ? 'bg-cyan-500/45 border-cyan-300 text-white scale-95 shadow-[0_0_18px_rgba(34,211,238,0.45)]'
              : 'bg-[#0b0e1d]/88 hover:bg-[#141a35] border-white/20 text-slate-100'
          }`}
        >
          <ArrowBigRight className="w-8 h-8 sm:w-9 sm:h-9 fill-current pointer-events-none" />
          <span className="font-display text-[10px] sm:text-[11px] font-bold tracking-wide leading-none pointer-events-none">
            KANAN
          </span>
          <span className="hidden md:inline text-[9px] text-slate-400 leading-none pointer-events-none">
            D / ▶
          </span>
        </button>
      </div>

      {/* Right Side: Auto Gas, Reset, Drift, Nitro, Rem, Jalan/Gas */}
      <div className="pointer-events-auto flex flex-col items-end gap-2 sm:gap-2.5 touch-none">
        {/* Top Row: Auto Gas, Reset, Drift & Nitro */}
        <div className="flex flex-wrap justify-end items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleAutoGas();
            }}
            onMouseDown={(e) => e.preventDefault()}
            aria-label="Auto Gas"
            title="Aktifkan gas otomatis agar cukup fokus belok kiri/kanan"
            className={`h-11 sm:h-12 px-3 rounded-xl border font-display text-[11px] sm:text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer touch-none ${
              autoGas
                ? 'bg-emerald-500/35 border-emerald-300 text-emerald-100 shadow-[0_0_14px_rgba(16,185,129,0.35)]'
                : 'bg-[#0b0e1d]/88 hover:bg-[#141a35] border-white/20 text-slate-300'
            }`}
          >
            <Gauge className="w-4 h-4 pointer-events-none" />
            <span className="pointer-events-none">AUTO GAS</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onResetPosition();
            }}
            onMouseDown={(e) => e.preventDefault()}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="Reset Posisi"
            className="h-11 sm:h-12 px-3 rounded-xl border bg-[#0b0e1d]/88 hover:bg-[#141a35] border-white/20 text-slate-200 font-display text-[11px] sm:text-xs font-bold flex items-center gap-1.5 transition-transform active:scale-95 cursor-pointer touch-none"
          >
            <RotateCcw className="w-4 h-4 text-cyan-400 pointer-events-none" />
            <span className="hidden sm:inline pointer-events-none">RESET</span>
          </button>

          <button
            type="button"
            {...bindHold('drift')}
            aria-label="Drift"
            className={`h-11 sm:h-12 px-3.5 rounded-xl border font-display text-[11px] sm:text-xs font-bold flex items-center gap-1.5 transition-transform cursor-pointer touch-none ${
              activeInput.drift
                ? 'bg-amber-500/50 border-amber-300 text-white scale-95 shadow-[0_0_16px_rgba(245,158,11,0.45)]'
                : 'bg-[#0b0e1d]/88 hover:bg-[#141a35] border-amber-400/40 text-amber-200'
            }`}
          >
            <Wind className="w-4 h-4 pointer-events-none" />
            <span className="pointer-events-none">DRIFT</span>
            <span className="hidden md:inline text-[9px] text-amber-300/75 pointer-events-none">
              (Shift)
            </span>
          </button>

          <button
            type="button"
            {...bindHold('nitro')}
            aria-label="Nitro Boost"
            className={`h-11 sm:h-12 px-3.5 rounded-xl border font-display text-[11px] sm:text-xs font-bold flex items-center gap-1.5 transition-transform cursor-pointer touch-none ${
              activeInput.nitro
                ? 'bg-sky-500/55 border-cyan-300 text-white scale-95 shadow-[0_0_18px_rgba(56,189,248,0.5)]'
                : 'bg-[#0b0e1d]/88 hover:bg-[#141a35] border-cyan-400/45 text-cyan-200'
            }`}
          >
            <Flame className="w-4 h-4 pointer-events-none" />
            <span className="pointer-events-none">NITRO</span>
            <span className="hidden md:inline text-[9px] text-cyan-300/75 pointer-events-none">
              (Spasi)
            </span>
          </button>
        </div>

        {/* Bottom Row: Rem & Jalan/Gas */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            {...bindHold('brake')}
            aria-label="Rem atau Mundur"
            className={`w-[74px] h-[74px] sm:w-[84px] sm:h-[84px] rounded-2xl border font-display flex flex-col items-center justify-center gap-0.5 transition-transform cursor-pointer touch-none ${
              activeInput.brake
                ? 'bg-red-500/55 border-red-300 text-white scale-95 shadow-[0_0_18px_rgba(239,68,68,0.45)]'
                : 'bg-[#0b0e1d]/88 hover:bg-[#141a35] border-red-400/40 text-red-200'
            }`}
          >
            <ArrowBigDown className="w-7 h-7 sm:w-8 sm:h-8 fill-current pointer-events-none" />
            <span className="text-[10px] sm:text-[11px] font-bold leading-none pointer-events-none">
              REM
            </span>
            <span className="hidden md:inline text-[9px] text-red-300/75 leading-none pointer-events-none">
              S / ▼
            </span>
          </button>

          <button
            type="button"
            {...bindHold('throttle')}
            aria-label="Jalan atau Gas"
            className={`w-[86px] h-[78px] sm:w-[98px] sm:h-[88px] rounded-2xl border font-display flex flex-col items-center justify-center gap-0.5 transition-transform cursor-pointer touch-none ${
              activeInput.throttle || autoGas
                ? 'bg-emerald-500/55 border-emerald-300 text-white scale-95 shadow-[0_0_20px_rgba(16,185,129,0.5)]'
                : 'bg-cyan-500/25 hover:bg-cyan-500/35 border-cyan-400/65 text-cyan-100'
            }`}
          >
            <ArrowBigUp className="w-8 h-8 sm:w-9 sm:h-9 fill-current pointer-events-none" />
            <span className="text-[11px] sm:text-xs font-bold leading-none pointer-events-none">
              JALAN / GAS
            </span>
            <span className="hidden md:inline text-[9px] text-cyan-200/80 leading-none pointer-events-none">
              W / ▲
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
