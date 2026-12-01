import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CarColorId,
  ClientToServerMessage,
  LeaderboardEntry,
  RacerTelemetry,
  RoomSnapshot,
  RoomSummary,
  ServerToClientMessage,
  SkillTier,
} from '../shared/types';

export interface MultiplayerCallbacks {
  onCountdown: (countdownStartAt: number, raceStartAt: number, room: RoomSnapshot) => void;
  onRaceSync: (racers: RacerTelemetry[], leaderboard: LeaderboardEntry[]) => void;
  onRaceFinished: (leaderboard: LeaderboardEntry[]) => void;
  onBackToLobby: () => void;
}

export function useMultiplayer(callbacks: MultiplayerCallbacks) {
  const wsRef = useRef<WebSocket | null>(null);
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;

  const [connected, setConnected] = useState(false);
  const [playerId, setPlayerId] = useState<string>('');
  const [openRooms, setOpenRooms] = useState<RoomSummary[]>([]);
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);

  const roomRef = useRef<RoomSnapshot | null>(null);
  roomRef.current = room;

  useEffect(() => {
    let closedByCleanup = false;
    let reconnectTimer: number | undefined;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        setError(null);
        ws.send(JSON.stringify({ type: 'room:list' } satisfies ClientToServerMessage));
      };

      ws.onmessage = (event) => {
        let msg: ServerToClientMessage;
        try {
          msg = JSON.parse(event.data as string) as ServerToClientMessage;
        } catch {
          return;
        }

        switch (msg.type) {
          case 'welcome':
            setPlayerId(msg.playerId);
            break;
          case 'rooms:list':
            setOpenRooms(msg.rooms);
            break;
          case 'room:joined':
            setPlayerId(msg.playerId);
            setRoom(msg.room);
            setError(null);
            break;
          case 'room:updated':
            setRoom(msg.room);
            if (msg.room.phase === 'lobby') {
              callbacksRef.current.onBackToLobby();
            }
            break;
          case 'room:error':
            setError(msg.message);
            break;
          case 'race:countdown':
            if (roomRef.current) {
              const localStartAt = Date.now() + (msg.countdownDurationMs ?? 3300);
              callbacksRef.current.onCountdown(Date.now(), localStartAt, roomRef.current);
            }
            break;
          case 'race:sync':
            callbacksRef.current.onRaceSync(msg.racers, msg.leaderboard);
            break;
          case 'race:finished':
            callbacksRef.current.onRaceFinished(msg.leaderboard);
            break;
        }
      };

      ws.onclose = () => {
        setConnected(false);
        wsRef.current = null;
        if (!closedByCleanup) {
          setRoom(null);
          reconnectTimer = window.setTimeout(connect, 1500);
        }
      };
    };

    connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  const send = useCallback((msg: ClientToServerMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const createRoom = useCallback(
    (
      name: string,
      color: CarColorId,
      withBots: boolean,
      skillTier: SkillTier,
      level: number,
      stageTitle: string,
    ) => {
      setError(null);
      send({ type: 'room:create', name, color, withBots, skillTier, level, stageTitle });
    },
    [send],
  );

  const joinRoom = useCallback(
    (code: string, name: string, color: CarColorId, level: number, stageTitle: string) => {
      setError(null);
      send({ type: 'room:join', code, name, color, level, stageTitle });
    },
    [send],
  );

  const updatePlayer = useCallback(
    (
      name: string,
      color: CarColorId,
      options?: { withBots?: boolean; skillTier?: SkillTier; level?: number; stageTitle?: string },
    ) => {
      send({
        type: 'room:update_player',
        name,
        color,
        withBots: options?.withBots,
        skillTier: options?.skillTier,
        level: options?.level,
        stageTitle: options?.stageTitle,
      });
    },
    [send],
  );

  const startRace = useCallback(() => {
    send({ type: 'room:start' });
  }, [send]);

  const restartRoom = useCallback(() => {
    send({ type: 'room:restart' });
  }, [send]);

  const leaveRoom = useCallback(() => {
    send({ type: 'room:leave' });
    setRoom(null);
    callbacksRef.current.onBackToLobby();
  }, [send]);

  const refreshRooms = useCallback(() => {
    send({ type: 'room:list' });
  }, [send]);

  const sendTelemetry = useCallback(
    (state: Omit<RacerTelemetry, 'id' | 'name' | 'color' | 'isBot' | 'level' | 'stageTitle'>) => {
      send({ type: 'player:state', state });
    },
    [send],
  );

  return {
    connected,
    playerId,
    openRooms,
    room,
    error,
    clearError: () => setError(null),
    createRoom,
    joinRoom,
    updatePlayer,
    startRace,
    restartRoom,
    leaveRoom,
    refreshRooms,
    sendTelemetry,
  };
}
