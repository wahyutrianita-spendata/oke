export type CarColorId = 'cyan' | 'crimson' | 'purple' | 'lime' | 'amber';

export type SkillTier = 'pemula' | 'menengah' | 'ahli';

export interface SkillTierConfig {
  id: SkillTier;
  label: string;
  subtitle: string;
  speedMultiplier: number;
  nitroChargeMultiplier: number;
  gripMultiplier: number;
  wallRetention: number;
  botSkillBase: number;
  botSkillStep: number;
  xpMultiplier: number;
}

export const SKILL_TIERS: Record<SkillTier, SkillTierConfig> = {
  pemula: {
    id: 'pemula',
    label: 'Pemula',
    subtitle: 'Kendali stabil, Nitro cepat terisi, AI ramah',
    speedMultiplier: 0.92,
    nitroChargeMultiplier: 1.35,
    gripMultiplier: 1.2,
    wallRetention: 0.94,
    botSkillBase: 0.72,
    botSkillStep: 0.03,
    xpMultiplier: 1.0,
  },
  menengah: {
    id: 'menengah',
    label: 'Menengah',
    subtitle: 'Kecepatan & drift arcade seimbang, AI kompetitif',
    speedMultiplier: 1.0,
    nitroChargeMultiplier: 1.0,
    gripMultiplier: 1.0,
    wallRetention: 0.88,
    botSkillBase: 0.86,
    botSkillStep: 0.04,
    xpMultiplier: 1.25,
  },
  ahli: {
    id: 'ahli',
    label: 'Ahli',
    subtitle: 'Kecepatan puncak +12%, drift tajam, AI agresif · XP 1.5x',
    speedMultiplier: 1.12,
    nitroChargeMultiplier: 0.95,
    gripMultiplier: 0.88,
    wallRetention: 0.8,
    botSkillBase: 0.97,
    botSkillStep: 0.04,
    xpMultiplier: 1.5,
  },
};

export interface PlayerProgression {
  xp: number;
  level: number;
  stageIndex: number;
  stageTitle: string;
  stageColor: string;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPct: number;
}

const LEVEL_XP_THRESHOLDS = [
  0,    // Lv 1
  100,  // Lv 2
  240,  // Lv 3
  420,  // Lv 4
  650,  // Lv 5
  930,  // Lv 6
  1260, // Lv 7
  1650, // Lv 8
  2100, // Lv 9
  2650, // Lv 10
  3300, // Lv 11
  4100, // Lv 12
];

export function computePlayerProgression(rawXp: number): PlayerProgression {
  const xp = Math.max(0, Math.floor(rawXp));
  let level = 1;
  for (let i = 1; i < LEVEL_XP_THRESHOLDS.length; i++) {
    if (xp >= LEVEL_XP_THRESHOLDS[i]) {
      level = i + 1;
    } else {
      break;
    }
  }
  if (xp >= LEVEL_XP_THRESHOLDS[LEVEL_XP_THRESHOLDS.length - 1]) {
    const extra = Math.floor((xp - 4100) / 900);
    level = LEVEL_XP_THRESHOLDS.length + extra;
  }

  const prevFloor =
    level <= LEVEL_XP_THRESHOLDS.length
      ? LEVEL_XP_THRESHOLDS[level - 1]
      : 4100 + (level - LEVEL_XP_THRESHOLDS.length) * 900;
  const nextFloor =
    level < LEVEL_XP_THRESHOLDS.length
      ? LEVEL_XP_THRESHOLDS[level]
      : prevFloor + 900;

  const span = Math.max(1, nextFloor - prevFloor);
  const progressPct = Math.min(100, Math.max(0, Math.round(((xp - prevFloor) / span) * 100)));

  let stageIndex = 1;
  let stageTitle = 'Rookie';
  let stageColor = '#94a3b8';

  if (level >= 11) {
    stageIndex = 5;
    stageTitle = 'Apex Legend';
    stageColor = '#f59e0b';
  } else if (level >= 8) {
    stageIndex = 4;
    stageTitle = 'Neon Pro';
    stageColor = '#e879f9';
  } else if (level >= 5) {
    stageIndex = 3;
    stageTitle = 'Drift Specialist';
    stageColor = '#38bdf8';
  } else if (level >= 3) {
    stageIndex = 2;
    stageTitle = 'Street Racer';
    stageColor = '#4ade80';
  }

  return {
    xp,
    level,
    stageIndex,
    stageTitle,
    stageColor,
    currentLevelXp: xp - prevFloor,
    nextLevelXp: nextFloor - prevFloor,
    progressPct,
  };
}

export function calculateRaceXp(rank: number, totalRacers: number, skillTier: SkillTier): number {
  const rankBonus = rank === 1 ? 150 : rank === 2 ? 105 : rank === 3 ? 75 : 50;
  const fieldBonus = Math.max(0, (totalRacers - 1) * 10);
  const mult = SKILL_TIERS[skillTier]?.xpMultiplier ?? 1.0;
  return Math.round((rankBonus + fieldBonus) * mult);
}

export interface CarColorPreset {
  id: CarColorId;
  label: string;
  hex: string;
  accentHex: string;
  numeric: number;
  accentNumeric: number;
}

export const CAR_COLORS: CarColorPreset[] = [
  {
    id: 'cyan',
    label: 'Neon Cyan',
    hex: '#06b6d4',
    accentHex: '#67e8f9',
    numeric: 0x06b6d4,
    accentNumeric: 0x67e8f9,
  },
  {
    id: 'crimson',
    label: 'Crimson Red',
    hex: '#ef4444',
    accentHex: '#fca5a5',
    numeric: 0xef4444,
    accentNumeric: 0xfca5a5,
  },
  {
    id: 'purple',
    label: 'Electric Purple',
    hex: '#a855f7',
    accentHex: '#d8b4fe',
    numeric: 0xa855f7,
    accentNumeric: 0xd8b4fe,
  },
  {
    id: 'lime',
    label: 'Lime Green',
    hex: '#84cc16',
    accentHex: '#bef264',
    numeric: 0x84cc16,
    accentNumeric: 0xbef264,
  },
  {
    id: 'amber',
    label: 'Solar Amber',
    hex: '#f59e0b',
    accentHex: '#fcd34d',
    numeric: 0xf59e0b,
    accentNumeric: 0xfcd34d,
  },
];

export const TOTAL_LAPS = 3;
export const MAX_PLAYERS = 4;

export interface RacerTelemetry {
  id: string;
  name: string;
  color: CarColorId;
  level?: number;
  stageTitle?: string;
  isBot?: boolean;
  x: number;
  y: number;
  z: number;
  heading: number;
  driftYaw: number;
  speed: number;
  steer: number;
  drifting: boolean;
  nitroActive: boolean;
  braking: boolean;
  lap: number;
  checkpoint: number;
  progress: number;
  finished: boolean;
  finishTimeMs: number | null;
}

export interface RoomPlayer {
  id: string;
  name: string;
  color: CarColorId;
  level: number;
  stageTitle: string;
  slot: number;
  isHost: boolean;
  connected: boolean;
}

export type RoomPhase = 'lobby' | 'countdown' | 'racing' | 'finished';

export interface RoomSummary {
  code: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  phase: RoomPhase;
  withBots: boolean;
  skillTier: SkillTier;
}

export interface RoomSnapshot {
  code: string;
  phase: RoomPhase;
  hostId: string;
  withBots: boolean;
  skillTier: SkillTier;
  countdownStartAt: number | null;
  raceStartAt: number | null;
  players: RoomPlayer[];
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  color: CarColorId;
  isBot: boolean;
  rank: number;
  finished: boolean;
  finishTimeMs: number | null;
  progress: number;
}

export type ClientToServerMessage =
  | { type: 'room:list' }
  | {
      type: 'room:create';
      name: string;
      color: CarColorId;
      withBots: boolean;
      skillTier: SkillTier;
      level: number;
      stageTitle: string;
    }
  | {
      type: 'room:join';
      code: string;
      name: string;
      color: CarColorId;
      level: number;
      stageTitle: string;
    }
  | {
      type: 'room:update_player';
      name: string;
      color: CarColorId;
      withBots?: boolean;
      skillTier?: SkillTier;
      level?: number;
      stageTitle?: string;
    }
  | { type: 'room:start' }
  | { type: 'room:restart' }
  | { type: 'room:leave' }
  | {
      type: 'player:state';
      state: Omit<RacerTelemetry, 'id' | 'name' | 'color' | 'isBot' | 'level' | 'stageTitle'>;
    };

export type ServerToClientMessage =
  | { type: 'welcome'; playerId: string }
  | { type: 'rooms:list'; rooms: RoomSummary[] }
  | { type: 'room:joined'; room: RoomSnapshot; playerId: string }
  | { type: 'room:updated'; room: RoomSnapshot }
  | { type: 'room:error'; message: string }
  | { type: 'race:countdown'; countdownStartAt: number; raceStartAt: number; countdownDurationMs: number }
  | { type: 'race:sync'; racers: RacerTelemetry[]; leaderboard: LeaderboardEntry[] }
  | { type: 'race:finished'; leaderboard: LeaderboardEntry[] };
