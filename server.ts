import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import {
  CAR_COLORS,
  CarColorId,
  ClientToServerMessage,
  LeaderboardEntry,
  MAX_PLAYERS,
  RacerTelemetry,
  RoomPhase,
  RoomPlayer,
  RoomSnapshot,
  RoomSummary,
  ServerToClientMessage,
  SKILL_TIERS,
  SkillTier,
  TOTAL_LAPS,
} from './src/shared/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

interface ServerPlayer extends RoomPlayer {
  ws: WebSocket;
  telemetry: RacerTelemetry;
}

interface ServerRoom {
  code: string;
  phase: RoomPhase;
  hostId: string;
  withBots: boolean;
  skillTier: SkillTier;
  countdownStartAt: number | null;
  raceStartAt: number | null;
  players: Map<string, ServerPlayer>;
  countdownTimer?: NodeJS.Timeout;
  syncInterval?: NodeJS.Timeout;
}

const rooms = new Map<string, ServerRoom>();
const clientRoomMap = new Map<string, string>();
const allSockets = new Map<string, WebSocket>();

function generateId(prefix = 'p'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let attempt = 0; attempt < 20; attempt++) {
    code = '';
    for (let i = 0; i < 5; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return `R${Date.now().toString().slice(-4)}`;
}

function sanitizeName(raw: string): string {
  const cleaned = String(raw || '')
    .replace(/[^\w\s\-_.]/g, '')
    .trim()
    .slice(0, 16);
  return cleaned || 'Pembalap';
}

function sanitizeColor(raw: string): CarColorId {
  return CAR_COLORS.some((c) => c.id === raw) ? (raw as CarColorId) : 'cyan';
}

function sanitizeSkillTier(raw: string | undefined): SkillTier {
  if (raw && raw in SKILL_TIERS) return raw as SkillTier;
  return 'menengah';
}

function sendMsg(ws: WebSocket, msg: ServerToClientMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function buildSnapshot(room: ServerRoom): RoomSnapshot {
  return {
    code: room.code,
    phase: room.phase,
    hostId: room.hostId,
    withBots: room.withBots,
    skillTier: room.skillTier,
    countdownStartAt: room.countdownStartAt,
    raceStartAt: room.raceStartAt,
    players: Array.from(room.players.values())
      .sort((a, b) => a.slot - b.slot)
      .map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        level: p.level,
        stageTitle: p.stageTitle,
        slot: p.slot,
        isHost: p.isHost,
        connected: p.connected,
      })),
  };
}

function broadcastRoom(room: ServerRoom, msg: ServerToClientMessage): void {
  const payload = JSON.stringify(msg);
  for (const player of room.players.values()) {
    if (player.ws.readyState === WebSocket.OPEN) {
      player.ws.send(payload);
    }
  }
}

function getOpenRooms(): RoomSummary[] {
  const list: RoomSummary[] = [];
  for (const room of rooms.values()) {
    if (room.phase === 'lobby' && room.players.size > 0) {
      const host = room.players.get(room.hostId);
      list.push({
        code: room.code,
        hostName: host?.name ?? 'Host',
        playerCount: room.players.size,
        maxPlayers: MAX_PLAYERS,
        phase: room.phase,
        withBots: room.withBots,
        skillTier: room.skillTier,
      });
    }
  }
  return list;
}

function broadcastRoomListToIdleClients(): void {
  const list = getOpenRooms();
  const payload = JSON.stringify({ type: 'rooms:list', rooms: list } satisfies ServerToClientMessage);
  for (const [playerId, ws] of allSockets.entries()) {
    if (!clientRoomMap.has(playerId) && ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

function computeLeaderboard(room: ServerRoom): LeaderboardEntry[] {
  const entries: LeaderboardEntry[] = Array.from(room.players.values()).map((p) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    isBot: false,
    rank: 1,
    finished: p.telemetry.finished,
    finishTimeMs: p.telemetry.finishTimeMs,
    progress: p.telemetry.progress,
  }));

  entries.sort((a, b) => {
    if (a.finished && b.finished) {
      return (a.finishTimeMs ?? 0) - (b.finishTimeMs ?? 0);
    }
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });

  entries.forEach((entry, idx) => {
    entry.rank = idx + 1;
  });
  return entries;
}

function createInitialTelemetry(
  id: string,
  name: string,
  color: CarColorId,
  level = 1,
  stageTitle = 'Rookie',
): RacerTelemetry {
  return {
    id,
    name,
    color,
    level,
    stageTitle,
    isBot: false,
    x: 0,
    y: 0,
    z: 0,
    heading: 0,
    driftYaw: 0,
    speed: 0,
    steer: 0,
    drifting: false,
    nitroActive: false,
    braking: false,
    lap: 1,
    checkpoint: 0,
    progress: 0,
    finished: false,
    finishTimeMs: null,
  };
}

function nextAvailableSlot(room: ServerRoom): number {
  const used = new Set(Array.from(room.players.values()).map((p) => p.slot));
  for (let i = 0; i < MAX_PLAYERS; i++) {
    if (!used.has(i)) return i;
  }
  return room.players.size;
}

function startRoomSyncLoop(room: ServerRoom): void {
  if (room.syncInterval) clearInterval(room.syncInterval);
  room.syncInterval = setInterval(() => {
    if (room.phase !== 'racing' && room.phase !== 'countdown') return;
    const racers = Array.from(room.players.values()).map((p) => p.telemetry);
    const leaderboard = computeLeaderboard(room);
    broadcastRoom(room, { type: 'race:sync', racers, leaderboard });
  }, 50); // 20 Hz server authoritative sync
}

function stopRoomTimers(room: ServerRoom): void {
  if (room.countdownTimer) {
    clearTimeout(room.countdownTimer);
    room.countdownTimer = undefined;
  }
  if (room.syncInterval) {
    clearInterval(room.syncInterval);
    room.syncInterval = undefined;
  }
}

function removePlayerFromRoom(playerId: string): void {
  const code = clientRoomMap.get(playerId);
  if (!code) return;
  clientRoomMap.delete(playerId);

  const room = rooms.get(code);
  if (!room) return;

  room.players.delete(playerId);

  if (room.players.size === 0) {
    stopRoomTimers(room);
    rooms.delete(code);
    broadcastRoomListToIdleClients();
    return;
  }

  if (room.hostId === playerId) {
    const nextHost = Array.from(room.players.values()).sort((a, b) => a.slot - b.slot)[0];
    if (nextHost) {
      nextHost.isHost = true;
      room.hostId = nextHost.id;
    }
  }

  broadcastRoom(room, { type: 'room:updated', room: buildSnapshot(room) });
  broadcastRoomListToIdleClients();
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const playerId = generateId('racer');
    allSockets.set(playerId, ws);
    sendMsg(ws, { type: 'welcome', playerId });
    sendMsg(ws, { type: 'rooms:list', rooms: getOpenRooms() });

    ws.on('message', (raw) => {
      let msg: ClientToServerMessage;
      try {
        msg = JSON.parse(raw.toString()) as ClientToServerMessage;
      } catch {
        return;
      }

      if (msg.type === 'room:list') {
        sendMsg(ws, { type: 'rooms:list', rooms: getOpenRooms() });
        return;
      }

      if (msg.type === 'room:create') {
        removePlayerFromRoom(playerId);
        const code = generateRoomCode();
        const name = sanitizeName(msg.name);
        const color = sanitizeColor(msg.color);
        const skillTier = sanitizeSkillTier(msg.skillTier);
        const level = Math.max(1, Number(msg.level) || 1);
        const stageTitle = String(msg.stageTitle || 'Rookie').slice(0, 24);
        const player: ServerPlayer = {
          id: playerId,
          name,
          color,
          level,
          stageTitle,
          slot: 0,
          isHost: true,
          connected: true,
          ws,
          telemetry: createInitialTelemetry(playerId, name, color, level, stageTitle),
        };
        const room: ServerRoom = {
          code,
          phase: 'lobby',
          hostId: playerId,
          withBots: Boolean(msg.withBots),
          skillTier,
          countdownStartAt: null,
          raceStartAt: null,
          players: new Map([[playerId, player]]),
        };
        rooms.set(code, room);
        clientRoomMap.set(playerId, code);
        sendMsg(ws, { type: 'room:joined', room: buildSnapshot(room), playerId });
        broadcastRoomListToIdleClients();
        return;
      }

      if (msg.type === 'room:join') {
        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          sendMsg(ws, { type: 'room:error', message: `Room "${code}" tidak ditemukan.` });
          return;
        }
        if (room.phase !== 'lobby') {
          sendMsg(ws, { type: 'room:error', message: 'Balapan di room ini sudah dimulai.' });
          return;
        }
        if (room.players.size >= MAX_PLAYERS) {
          sendMsg(ws, { type: 'room:error', message: 'Room sudah penuh (maksimal 4 pemain).' });
          return;
        }

        removePlayerFromRoom(playerId);
        const name = sanitizeName(msg.name);
        const color = sanitizeColor(msg.color);
        const level = Math.max(1, Number(msg.level) || 1);
        const stageTitle = String(msg.stageTitle || 'Rookie').slice(0, 24);
        const slot = nextAvailableSlot(room);
        const player: ServerPlayer = {
          id: playerId,
          name,
          color,
          level,
          stageTitle,
          slot,
          isHost: false,
          connected: true,
          ws,
          telemetry: createInitialTelemetry(playerId, name, color, level, stageTitle),
        };
        room.players.set(playerId, player);
        clientRoomMap.set(playerId, code);

        const snapshot = buildSnapshot(room);
        sendMsg(ws, { type: 'room:joined', room: snapshot, playerId });
        broadcastRoom(room, { type: 'room:updated', room: snapshot });
        broadcastRoomListToIdleClients();
        return;
      }

      const roomCode = clientRoomMap.get(playerId);
      if (!roomCode) return;
      const room = rooms.get(roomCode);
      if (!room) return;
      const player = room.players.get(playerId);
      if (!player) return;

      if (msg.type === 'room:update_player') {
        player.name = sanitizeName(msg.name);
        player.color = sanitizeColor(msg.color);
        if (typeof msg.level === 'number') player.level = Math.max(1, msg.level);
        if (typeof msg.stageTitle === 'string') player.stageTitle = msg.stageTitle.slice(0, 24);
        player.telemetry.name = player.name;
        player.telemetry.color = player.color;
        player.telemetry.level = player.level;
        player.telemetry.stageTitle = player.stageTitle;
        if (player.isHost && typeof msg.withBots === 'boolean') {
          room.withBots = msg.withBots;
        }
        if (player.isHost && msg.skillTier) {
          room.skillTier = sanitizeSkillTier(msg.skillTier);
        }
        broadcastRoom(room, { type: 'room:updated', room: buildSnapshot(room) });
        broadcastRoomListToIdleClients();
        return;
      }

      if (msg.type === 'room:leave') {
        removePlayerFromRoom(playerId);
        sendMsg(ws, { type: 'rooms:list', rooms: getOpenRooms() });
        return;
      }

      if (msg.type === 'room:start') {
        if (room.hostId !== playerId || room.phase !== 'lobby') return;

        for (const p of room.players.values()) {
          p.telemetry = createInitialTelemetry(p.id, p.name, p.color, p.level, p.stageTitle);
        }

        const now = Date.now();
        room.phase = 'countdown';
        room.countdownStartAt = now;
        room.raceStartAt = now + 3300; // 3..2..1..GO!

        broadcastRoom(room, {
          type: 'race:countdown',
          countdownStartAt: room.countdownStartAt,
          raceStartAt: room.raceStartAt,
          countdownDurationMs: 3300,
        });
        broadcastRoom(room, { type: 'room:updated', room: buildSnapshot(room) });
        broadcastRoomListToIdleClients();

        startRoomSyncLoop(room);

        if (room.countdownTimer) clearTimeout(room.countdownTimer);
        room.countdownTimer = setTimeout(() => {
          if (!rooms.has(room.code)) return;
          room.phase = 'racing';
          broadcastRoom(room, { type: 'room:updated', room: buildSnapshot(room) });
        }, 3300);
        return;
      }

      if (msg.type === 'room:restart') {
        if (room.hostId !== playerId) return;
        stopRoomTimers(room);
        room.phase = 'lobby';
        room.countdownStartAt = null;
        room.raceStartAt = null;
        for (const p of room.players.values()) {
          p.telemetry = createInitialTelemetry(p.id, p.name, p.color, p.level, p.stageTitle);
        }
        broadcastRoom(room, { type: 'room:updated', room: buildSnapshot(room) });
        broadcastRoomListToIdleClients();
        return;
      }

      if (msg.type === 'player:state') {
        const s = msg.state;
        const t = player.telemetry;
        t.x = Number(s.x) || 0;
        t.y = Number(s.y) || 0;
        t.z = Number(s.z) || 0;
        t.heading = Number(s.heading) || 0;
        t.driftYaw = Number(s.driftYaw) || 0;
        t.speed = Number(s.speed) || 0;
        t.steer = Number(s.steer) || 0;
        t.drifting = Boolean(s.drifting);
        t.nitroActive = Boolean(s.nitroActive);
        t.braking = Boolean(s.braking);
        t.lap = Math.max(1, Math.min(TOTAL_LAPS + 1, Number(s.lap) || 1));
        t.checkpoint = Number(s.checkpoint) || 0;
        t.progress = Number(s.progress) || 0;

        if (!t.finished && s.finished) {
          t.finished = true;
          t.finishTimeMs =
            typeof s.finishTimeMs === 'number' && s.finishTimeMs > 0
              ? s.finishTimeMs
              : Math.max(0, Date.now() - (room.raceStartAt ?? Date.now()));
        }

        // Check if all human players finished
        const humans = Array.from(room.players.values());
        if (room.phase === 'racing' && humans.length > 0 && humans.every((h) => h.telemetry.finished)) {
          room.phase = 'finished';
          const leaderboard = computeLeaderboard(room);
          broadcastRoom(room, { type: 'race:finished', leaderboard });
          broadcastRoom(room, { type: 'room:updated', room: buildSnapshot(room) });
        }
      }
    });

    ws.on('close', () => {
      allSockets.delete(playerId);
      removePlayerFromRoom(playerId);
    });
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Neon Apex 3D server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
