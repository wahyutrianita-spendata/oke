import React from 'react';
import { Award, LogOut, RotateCcw, TrendingUp } from 'lucide-react';
import {
  CAR_COLORS,
  LeaderboardEntry,
  PlayerProgression,
  SKILL_TIERS,
  SkillTier,
} from '../shared/types';
import { formatRaceTime } from './RaceHud';

interface LeaderboardModalProps {
  entries: LeaderboardEntry[];
  localPlayerId: string;
  isHost: boolean;
  skillTier: SkillTier;
  earnedXp: number;
  leveledUp: boolean;
  progression: PlayerProgression;
  onPlayAgain: () => void;
  onLeaveRoom: () => void;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  entries,
  localPlayerId,
  isHost,
  skillTier,
  earnedXp,
  leveledUp,
  progression,
  onPlayAgain,
  onLeaveRoom,
}) => {
  const localEntry = entries.find((e) => e.id === localPlayerId);
  const tierLabel = SKILL_TIERS[skillTier]?.label ?? 'Menengah';

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/60">
      <div className="w-full max-w-lg bg-[#0b0e1d]/96 border border-white/15 rounded-2xl p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-300">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-2xl font-bold text-white">
                Hasil Balapan
              </h2>
              <p className="text-xs text-slate-400">
                {localEntry
                  ? `Finis posisi ke-${localEntry.rank} · Level ${tierLabel}`
                  : `Balapan 3 Lap Selesai · Level ${tierLabel}`}
              </p>
            </div>
          </div>
        </div>

        {/* Earned XP & Skill Progression Card */}
        <div className="rounded-xl bg-[#13172c] border border-cyan-400/25 px-4 py-3 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-cyan-400" />
              <span className="font-display text-sm font-bold text-white">
                Tahap {progression.stageIndex} · {progression.stageTitle} (Lv.{progression.level})
              </span>
            </div>
            <span className="font-mono-num text-sm font-bold text-cyan-300">
              +{earnedXp} XP
            </span>
          </div>

          <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden border border-white/10">
            <div
              className="h-full bg-gradient-to-r from-cyan-500 to-sky-400 transition-all duration-500"
              style={{ width: `${progression.progressPct}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
            <span>
              {leveledUp
                ? `Selamat! Kemahiran naik ke Level ${progression.level}`
                : `Total ${progression.xp} XP`}
            </span>
            <span>
              {progression.currentLevelXp}/{progression.nextLevelXp} XP
            </span>
          </div>
        </div>

        <div className="space-y-2">
          {entries.map((entry) => {
            const colorHex = CAR_COLORS.find((c) => c.id === entry.color)?.hex ?? '#06b6d4';
            const isLocal = entry.id === localPlayerId;
            return (
              <div
                key={entry.id}
                className={`flex items-center justify-between rounded-xl px-4 py-3 border ${
                  isLocal
                    ? 'bg-cyan-500/15 border-cyan-400/45'
                    : 'bg-[#13172c] border-white/10'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`font-display text-lg font-bold w-7 tabular-nums ${
                      entry.rank === 1
                        ? 'text-amber-300'
                        : entry.rank === 2
                          ? 'text-slate-200'
                          : entry.rank === 3
                            ? 'text-orange-300'
                            : 'text-slate-400'
                    }`}
                  >
                    #{entry.rank}
                  </span>

                  <span
                    className="w-3.5 h-3.5 rounded-sm shrink-0"
                    style={{ backgroundColor: colorHex }}
                  />

                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">
                      {entry.name}
                      {isLocal ? ' (Kamu)' : ''}
                      {entry.isBot ? ' · AI' : ''}
                    </div>
                  </div>
                </div>

                <div className="font-mono-num text-sm font-semibold text-slate-200 tabular-nums shrink-0">
                  {entry.finished && entry.finishTimeMs !== null
                    ? formatRaceTime(entry.finishTimeMs)
                    : 'Sedang Berjalan'}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-3 pt-1">
          <button
            type="button"
            onClick={onLeaveRoom}
            className="flex items-center justify-center gap-2 rounded-xl bg-white/10 hover:bg-white/16 border border-white/15 px-4 py-3 text-sm font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>Lobi Utama</span>
          </button>

          {isHost ? (
            <button
              type="button"
              onClick={onPlayAgain}
              className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-base py-3 px-4 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Kembali ke Room</span>
            </button>
          ) : (
            <div className="flex-1 text-center text-xs text-slate-400 py-3 px-3 rounded-xl bg-white/5 border border-white/10">
              Menunggu Host untuk balapan berikutnya...
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
