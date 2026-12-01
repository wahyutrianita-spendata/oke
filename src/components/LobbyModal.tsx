import React, { useState } from 'react';
import {
  Check,
  Copy,
  LogOut,
  Play,
  RefreshCw,
  ShieldAlert,
  Trophy,
  Users,
} from 'lucide-react';
import {
  CAR_COLORS,
  CarColorId,
  MAX_PLAYERS,
  PlayerProgression,
  RoomSnapshot,
  RoomSummary,
  SKILL_TIERS,
  SkillTier,
} from '../shared/types';

interface LobbyModalProps {
  connected: boolean;
  playerId: string;
  playerName: string;
  playerColor: CarColorId;
  withBots: boolean;
  skillTier: SkillTier;
  progression: PlayerProgression;
  room: RoomSnapshot | null;
  openRooms: RoomSummary[];
  error: string | null;
  onNameChange: (name: string) => void;
  onColorChange: (color: CarColorId) => void;
  onWithBotsChange: (withBots: boolean) => void;
  onSkillTierChange: (tier: SkillTier) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onStartRace: () => void;
  onLeaveRoom: () => void;
  onRefreshRooms: () => void;
}

const TIER_ORDER: SkillTier[] = ['pemula', 'menengah', 'ahli'];

export const LobbyModal: React.FC<LobbyModalProps> = ({
  connected,
  playerId,
  playerName,
  playerColor,
  withBots,
  skillTier,
  progression,
  room,
  openRooms,
  error,
  onNameChange,
  onColorChange,
  onWithBotsChange,
  onSkillTierChange,
  onCreateRoom,
  onJoinRoom,
  onStartRace,
  onLeaveRoom,
  onRefreshRooms,
}) => {
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);

  const isHost = room ? room.hostId === playerId : false;
  const activeTier = room ? room.skillTier : skillTier;
  const activeTierConfig = SKILL_TIERS[activeTier] ?? SKILL_TIERS.menengah;

  const handleCopyCode = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col lg:flex-row items-center lg:items-stretch justify-end p-4 sm:p-6 lg:p-8">
      {/* Top-Left Brand Mark over 3D Car Showcase */}
      <div className="w-full lg:flex-1 flex flex-col justify-between pointer-events-none mb-4 lg:mb-0">
        <div>
          <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white drop-shadow-md">
            NEON APEX <span className="text-cyan-400">3D</span>
          </h1>
          <p className="mt-1.5 text-sm sm:text-base text-slate-300 max-w-md">
            Balapan sirkuit malam futuristik 3 lap. Pilih tingkat kemahiran, kumpulkan XP, dan naikkan pangkat pembalapmu.
          </p>
        </div>

        <div className="hidden lg:block text-xs text-slate-400 space-y-1">
          <div>Desktop: WASD / Panah · Shift (Drift) · Spasi (Nitro) · R (Reset)</div>
          <div>Tombol kontrol layar juga aktif untuk klik mouse maupun layar sentuh HP</div>
        </div>
      </div>

      {/* Right Control Panel */}
      <div className="pointer-events-auto w-full max-w-md bg-[#0b0e1d]/92 border border-white/12 rounded-2xl p-5 sm:p-6 shadow-2xl flex flex-col justify-between max-h-[84vh] lg:max-h-full overflow-y-auto">
        <div className="space-y-4">
          {/* Connection Status Bar */}
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <span className="font-display text-lg font-semibold text-white tracking-wide">
              {room ? `Room ${room.code}` : 'Garasi & Lobi'}
            </span>
            <span className={`text-xs font-medium ${connected ? 'text-cyan-400' : 'text-amber-400'}`}>
              {connected ? 'Server Terhubung' : 'Menghubungkan...'}
            </span>
          </div>

          {/* Player Skill Stage Progression Summary */}
          <div className="rounded-xl bg-[#12162b] border border-white/10 px-3.5 py-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Trophy className="w-4 h-4 shrink-0" style={{ color: progression.stageColor }} />
                <span className="font-display text-sm font-bold text-white truncate">
                  Tahap {progression.stageIndex} · {progression.stageTitle}
                </span>
              </div>
              <span className="font-mono-num text-xs font-semibold text-cyan-300 shrink-0">
                Lv.{progression.level}
              </span>
            </div>

            <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden border border-white/10">
              <div
                className="h-full bg-gradient-to-r from-cyan-500 to-sky-400 transition-all duration-300"
                style={{ width: `${progression.progressPct}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
              <span>Total {progression.xp} XP</span>
              <span>
                {progression.currentLevelXp}/{progression.nextLevelXp} XP ke Lv.{progression.level + 1}
              </span>
            </div>
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-lg bg-red-500/15 border border-red-400/30 px-3 py-2 text-xs text-red-200">
              <ShieldAlert className="w-4 h-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          {/* Racer Name & Car Color Picker */}
          <div className="space-y-3">
            <div>
              <label
                htmlFor="racer-name"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Nama Pembalap
              </label>
              <input
                id="racer-name"
                type="text"
                maxLength={16}
                value={playerName}
                onChange={(e) => onNameChange(e.target.value)}
                placeholder="Masukkan nama..."
                className="w-full rounded-lg bg-[#14182e] border border-white/15 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400 transition-colors"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                Warna Mobil
              </span>
              <div className="grid grid-cols-5 gap-2">
                {CAR_COLORS.map((c) => {
                  const selected = playerColor === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onColorChange(c.id)}
                      title={c.label}
                      className={`group flex flex-col items-center gap-1 rounded-lg p-1.5 border transition-all cursor-pointer ${
                        selected
                          ? 'bg-white/12 border-cyan-400'
                          : 'bg-[#14182e]/70 border-white/10 hover:border-white/30'
                      }`}
                    >
                      <span
                        className="w-5 h-5 rounded-md shadow-inner"
                        style={{ backgroundColor: c.hex }}
                      />
                      <span className="text-[10px] text-slate-300 truncate max-w-full">
                        {c.label.split(' ')[1] || c.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Skill Tier Selector (Editable outside room or by Host inside room) */}
          <div className="space-y-1.5 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">
                Level Kemahiran Balapan
              </span>
              {room && !isHost && (
                <span className="text-[11px] text-slate-400">Diatur Host</span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#14182e] border border-white/10">
              {TIER_ORDER.map((tierId) => {
                const cfg = SKILL_TIERS[tierId];
                const isSelected = activeTier === tierId;
                const canChange = !room || isHost;
                return (
                  <button
                    key={tierId}
                    type="button"
                    disabled={!canChange}
                    onClick={() => onSkillTierChange(tierId)}
                    className={`rounded-lg py-2 px-2 text-xs font-display font-bold transition-colors ${
                      canChange ? 'cursor-pointer' : 'cursor-default'
                    } ${
                      isSelected
                        ? tierId === 'ahli'
                          ? 'bg-amber-500 text-slate-950'
                          : tierId === 'menengah'
                            ? 'bg-cyan-500 text-slate-950'
                            : 'bg-emerald-500 text-slate-950'
                        : 'text-slate-300 hover:bg-white/6'
                    }`}
                  >
                    {cfg.label}
                  </button>
                );
              })}
            </div>

            <p className="text-[11px] text-slate-400 leading-snug">
              {activeTierConfig.subtitle}
            </p>
          </div>

          {/* Inside Room View vs Join/Create View */}
          {room ? (
            <div className="space-y-3.5 pt-2 border-t border-white/10">
              {/* Room Code Share Box */}
              <div className="flex items-center justify-between rounded-xl bg-[#13172c] border border-cyan-400/25 px-4 py-2.5">
                <div>
                  <div className="text-[11px] text-slate-400">Kode Room Balapan</div>
                  <div className="font-mono-num text-2xl font-bold tracking-widest text-cyan-300">
                    {room.code}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="flex items-center gap-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 px-3 py-2 text-xs font-medium text-cyan-300 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Disalin' : 'Salin'}</span>
                </button>
              </div>

              {/* Player Slots */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Pembalap di Room ({room.players.length}/{MAX_PLAYERS})</span>
                  {room.withBots && <span>Slot kosong diisi AI Bot</span>}
                </div>
                <div className="space-y-1.5">
                  {room.players.map((p) => {
                    const colorHex = CAR_COLORS.find((c) => c.id === p.color)?.hex ?? '#06b6d4';
                    return (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-lg bg-[#14182e] border border-white/10 px-3 py-2 text-sm"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-3 h-3 rounded-sm shrink-0"
                            style={{ backgroundColor: colorHex }}
                          />
                          <div className="min-w-0">
                            <div className="text-white font-medium truncate leading-tight">
                              {p.name}
                            </div>
                            <div className="text-[11px] text-slate-400 leading-tight">
                              Lv.{p.level ?? 1} · {p.stageTitle ?? 'Rookie'}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs text-slate-400 shrink-0">
                          {p.isHost ? 'Host' : `Grid ${p.slot + 1}`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Host Bot Toggle */}
              {isHost && (
                <label className="flex items-center justify-between rounded-lg bg-[#14182e]/70 border border-white/10 px-3 py-2 cursor-pointer">
                  <span className="text-xs text-slate-200">Isi grid kosong dengan AI Bot</span>
                  <input
                    type="checkbox"
                    checked={room.withBots}
                    onChange={(e) => onWithBotsChange(e.target.checked)}
                    className="w-4 h-4 accent-cyan-400 cursor-pointer"
                  />
                </label>
              )}

              {/* Room Action Buttons */}
              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 px-4 py-3 text-sm font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Keluar</span>
                </button>
                {isHost ? (
                  <button
                    type="button"
                    onClick={onStartRace}
                    className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-base py-3 px-4 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Mulai Balapan</span>
                  </button>
                ) : (
                  <div className="flex-1 text-center text-xs text-slate-300 py-3 px-3 rounded-xl bg-white/5 border border-white/10">
                    Menunggu Host memulai balapan...
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3.5 pt-2 border-t border-white/10">
              {/* Create Room Section */}
              <div className="space-y-2">
                <label className="flex items-center justify-between rounded-lg bg-[#14182e]/70 border border-white/10 px-3 py-2 cursor-pointer">
                  <span className="text-xs text-slate-200">Tambah Lawan AI Bot (maks. 4 mobil)</span>
                  <input
                    type="checkbox"
                    checked={withBots}
                    onChange={(e) => onWithBotsChange(e.target.checked)}
                    className="w-4 h-4 accent-cyan-400 cursor-pointer"
                  />
                </label>
                <button
                  type="button"
                  disabled={!connected}
                  onClick={onCreateRoom}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-display font-bold text-base py-3 px-4 transition-colors cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Buat Room Baru</span>
                </button>
              </div>

              {/* Join Room by Code */}
              <div className="space-y-2 pt-2 border-t border-white/10">
                <label
                  htmlFor="join-code"
                  className="block text-xs font-medium text-slate-300"
                >
                  Gabung dengan Kode Room
                </label>
                <div className="flex gap-2">
                  <input
                    id="join-code"
                    type="text"
                    maxLength={6}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="CONTOH: A7K9P"
                    className="flex-1 rounded-lg bg-[#14182e] border border-white/15 px-3 py-2 text-sm font-mono-num uppercase tracking-wider text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    disabled={!connected || joinCode.trim().length < 3}
                    onClick={() => onJoinRoom(joinCode.trim())}
                    className="rounded-lg bg-white/12 hover:bg-white/20 disabled:opacity-40 border border-white/15 px-4 py-2 text-sm font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Gabung
                  </button>
                </div>
              </div>

              {/* Open Public Rooms */}
              <div className="space-y-2 pt-2 border-t border-white/10">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Room Terbuka</span>
                  </span>
                  <button
                    type="button"
                    onClick={onRefreshRooms}
                    className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Segarkan</span>
                  </button>
                </div>

                {openRooms.length === 0 ? (
                  <div className="text-xs text-slate-400 py-1.5">
                    Belum ada room terbuka. Buat room baru untuk mulai balapan!
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-28 overflow-y-auto">
                    {openRooms.map((r) => (
                      <button
                        key={r.code}
                        type="button"
                        onClick={() => onJoinRoom(r.code)}
                        className="w-full flex items-center justify-between rounded-lg bg-[#14182e] hover:bg-[#1b203d] border border-white/10 px-3 py-2 text-left transition-colors cursor-pointer"
                      >
                        <div>
                          <div className="text-xs font-semibold text-white">
                            Room {r.code} · {r.hostName}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {r.playerCount}/{r.maxPlayers} Pembalap · {SKILL_TIERS[r.skillTier]?.label ?? 'Menengah'}
                          </div>
                        </div>
                        <span className="text-xs font-semibold text-cyan-400">Gabung</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
