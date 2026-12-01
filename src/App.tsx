import { useCallback, useEffect, useRef, useState } from 'react';
import { LeaderboardModal } from './components/LeaderboardModal';
import { LobbyModal } from './components/LobbyModal';
import { MobileControls } from './components/MobileControls';
import { RaceHud } from './components/RaceHud';
import { CarInput } from './game/physics';
import {
  HudSnapshot,
  NametagScreenPos,
  RaceEngine,
} from './game/RaceEngine';
import { useMultiplayer } from './hooks/useMultiplayer';
import {
  calculateRaceXp,
  CarColorId,
  computePlayerProgression,
  LeaderboardEntry,
  RacerTelemetry,
  RoomSnapshot,
  SkillTier,
  TOTAL_LAPS,
} from './shared/types';

const XP_STORAGE_KEY = 'neon_apex_xp_v1';

function loadSavedXp(): number {
  try {
    const raw = window.localStorage.getItem(XP_STORAGE_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

type AppScreen = 'lobby' | 'racing' | 'finished';

const INITIAL_HUD: HudSnapshot = {
  kmh: 0,
  nitro: 50,
  nitroActive: false,
  drifting: false,
  turboActive: false,
  lap: 1,
  totalLaps: TOTAL_LAPS,
  rank: 1,
  totalRacers: 1,
  raceTimeMs: 0,
  wrongWay: false,
  countdownText: null,
  minimapRacers: [],
};

const INITIAL_INPUT: CarInput = {
  throttle: false,
  brake: false,
  left: false,
  right: false,
  drift: false,
  nitro: false,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RaceEngine | null>(null);
  const nametagContainerRef = useRef<HTMLDivElement | null>(null);
  const nametagElementsRef = useRef<Map<string, HTMLDivElement>>(new Map());

  const [screen, setScreen] = useState<AppScreen>('lobby');
  const [playerName, setPlayerName] = useState<string>('Pembalap1');
  const [playerColor, setPlayerColor] = useState<CarColorId>('cyan');
  const [withBots, setWithBots] = useState<boolean>(true);
  const [skillTier, setSkillTier] = useState<SkillTier>('menengah');
  const [xp, setXp] = useState<number>(() => loadSavedXp());
  const [earnedXp, setEarnedXp] = useState<number>(0);
  const [leveledUp, setLeveledUp] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(false);
  const [touchEnabled, setTouchEnabled] = useState<boolean>(true);
  const [autoGas, setAutoGas] = useState<boolean>(false);
  const [activeInput, setActiveInput] = useState<CarInput>(INITIAL_INPUT);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [minimapPath, setMinimapPath] = useState<{ x: number; y: number }[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [webglError, setWebglError] = useState<boolean>(false);

  const progression = computePlayerProgression(xp);
  const screenRef = useRef<AppScreen>(screen);
  screenRef.current = screen;
  const autoGasRef = useRef<boolean>(autoGas);
  autoGasRef.current = autoGas;
  const raceAwardedRef = useRef<boolean>(false);
  const activeTierRef = useRef<SkillTier>(skillTier);
  activeTierRef.current = skillTier;
  const xpRef = useRef<number>(xp);
  xpRef.current = xp;

  const updateNametagDOM = useCallback((tags: NametagScreenPos[]) => {
    const container = nametagContainerRef.current;
    if (!container) return;

    const map = nametagElementsRef.current;
    const activeIds = new Set<string>();

    for (const tag of tags) {
      activeIds.add(tag.id);
      let el = map.get(tag.id);
      if (!el) {
        el = document.createElement('div');
        el.className =
          'absolute top-0 left-0 -translate-x-1/2 -translate-y-full pointer-events-none px-2.5 py-1 rounded-lg bg-[#090c1a]/85 border border-white/15 text-xs font-semibold text-white whitespace-nowrap shadow-md flex items-center gap-1.5';
        container.appendChild(el);
        map.set(tag.id, el);
      }
      el.style.transform = `translate3d(${tag.x.toFixed(1)}px, ${tag.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      el.style.borderColor = `${tag.colorHex}80`;
      el.textContent = `#${tag.rank} ${tag.name}${tag.isBot ? ' · AI' : ''}`;
    }

    for (const [id, el] of map.entries()) {
      if (!activeIds.has(id)) {
        el.remove();
        map.delete(id);
      }
    }
  }, []);

  const awardRaceXp = useCallback((board: LeaderboardEntry[], localId: string) => {
    if (raceAwardedRef.current) return;
    raceAwardedRef.current = true;
    const myRank = board.find((e) => e.id === localId)?.rank ?? board.length;
    const gained = calculateRaceXp(myRank, board.length, activeTierRef.current);
    const prevLevel = computePlayerProgression(xpRef.current).level;
    const nextXp = xpRef.current + gained;
    const nextLevel = computePlayerProgression(nextXp).level;
    setEarnedXp(gained);
    setLeveledUp(nextLevel > prevLevel);
    setXp(nextXp);
    try {
      window.localStorage.setItem(XP_STORAGE_KEY, String(nextXp));
    } catch {
      // Ignore storage quota issues
    }
  }, []);

  const mp = useMultiplayer({
    onCountdown: (_countdownStartAt, raceStartAt, activeRoom: RoomSnapshot) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.audio.unlock();
      raceAwardedRef.current = false;
      setEarnedXp(0);
      setLeveledUp(false);
      activeTierRef.current = activeRoom.skillTier;
      setSkillTier(activeRoom.skillTier);
      engine.startRace({
        players: activeRoom.players,
        localPlayerId: mp.playerId,
        raceStartAt,
        withBots: activeRoom.withBots,
        skillTier: activeRoom.skillTier,
      });
      setAutoGas(false);
      setActiveInput(INITIAL_INPUT);
      engine.setInput(INITIAL_INPUT);
      setLeaderboard([]);
      setScreen('racing');
    },
    onRaceSync: (racers: RacerTelemetry[], board: LeaderboardEntry[]) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.applyRemoteSync(racers);

      const localDone = racers.some((r) => r.id === mp.playerId && r.finished);
      if (localDone && screenRef.current === 'racing') {
        awardRaceXp(board, mp.playerId);
        setLeaderboard(board);
        setScreen('finished');
      } else if (screenRef.current === 'finished') {
        setLeaderboard(board);
      }
    },
    onRaceFinished: (board: LeaderboardEntry[]) => {
      engineRef.current?.setFinished();
      awardRaceXp(board, mp.playerId);
      setLeaderboard(board);
      setScreen('finished');
    },
    onBackToLobby: () => {
      setAutoGas(false);
      setActiveInput(INITIAL_INPUT);
      engineRef.current?.setInput(INITIAL_INPUT);
      engineRef.current?.enterLobbyMode();
      setLeaderboard([]);
      setScreen('lobby');
    },
  });

  // Keep playerId synced to RaceEngine
  useEffect(() => {
    if (mp.playerId && engineRef.current) {
      engineRef.current.setLocalIdentity(mp.playerId, playerName, playerColor);
    }
  }, [mp.playerId, playerName, playerColor]);

  // Initialize Three.js Engine once
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    let engine: RaceEngine;
    try {
      engine = new RaceEngine(mount);
    } catch {
      setWebglError(true);
      return;
    }

    engineRef.current = engine;
    setMinimapPath(engine.getMinimapPathPoints());

    engine.onHudUpdate = (nextHud) => {
      setHud(nextHud);
    };
    engine.onNametagsUpdate = updateNametagDOM;
    engine.onLocalStateEmit = (state) => {
      mp.sendTelemetry(state);
    };
    engine.onSoloFinish = (board) => {
      awardRaceXp(board, mp.playerId || 'local');
      setLeaderboard(board);
      setScreen('finished');
    };

    const canvas = mount.querySelector('canvas');
    const handleLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    const handleRestored = () => {
      setWebglError(false);
    };
    canvas?.addEventListener('webglcontextlost', handleLost);
    canvas?.addEventListener('webglcontextrestored', handleRestored);

    return () => {
      canvas?.removeEventListener('webglcontextlost', handleLost);
      canvas?.removeEventListener('webglcontextrestored', handleRestored);
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keyboard Controls
  useEffect(() => {
    const unlockAudio = () => {
      engineRef.current?.audio.unlock();
    };

    const handleKey = (isDown: boolean) => (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }

      if (isDown) unlockAudio();

      const engine = engineRef.current;
      if (!engine) return;

      const applyPartial = (partial: Partial<CarInput>) => {
        engine.setInput(partial);
        setActiveInput((prev) => ({ ...prev, ...partial }));
      };

      switch (e.code) {
        case 'KeyW':
        case 'ArrowUp':
          applyPartial({ throttle: isDown });
          break;
        case 'KeyS':
        case 'ArrowDown':
          applyPartial({ brake: isDown });
          break;
        case 'KeyA':
        case 'ArrowLeft':
          applyPartial({ left: isDown });
          break;
        case 'KeyD':
        case 'ArrowRight':
          applyPartial({ right: isDown });
          break;
        case 'ShiftLeft':
        case 'ShiftRight':
          applyPartial({ drift: isDown });
          break;
        case 'Space':
          if (screenRef.current === 'racing') e.preventDefault();
          applyPartial({ nitro: isDown });
          break;
        case 'KeyR':
          if (isDown && screenRef.current === 'racing') {
            engine.resetPosition();
          }
          break;
      }
    };

    const handleBlur = () => {
      const resetState: CarInput = {
        ...INITIAL_INPUT,
        throttle: autoGasRef.current,
      };
      engineRef.current?.setInput(resetState);
      setActiveInput(resetState);
    };

    const onKeyDown = handleKey(true);
    const onKeyUp = handleKey(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('pointerdown', unlockAudio, { once: true });

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('pointerdown', unlockAudio);
    };
  }, []);

  const handleNameChange = (name: string) => {
    setPlayerName(name);
    engineRef.current?.setLocalIdentity(mp.playerId || 'local', name, playerColor);
    if (mp.room) {
      mp.updatePlayer(name, playerColor);
    }
  };

  const handleColorChange = (color: CarColorId) => {
    setPlayerColor(color);
    engineRef.current?.setLocalIdentity(mp.playerId || 'local', playerName, color);
    if (mp.room) {
      mp.updatePlayer(playerName, color);
    }
  };

  const handleWithBotsChange = (nextBots: boolean) => {
    setWithBots(nextBots);
    if (mp.room && mp.room.hostId === mp.playerId) {
      mp.updatePlayer(playerName, playerColor, { withBots: nextBots });
    }
  };

  const handleSkillTierChange = (nextTier: SkillTier) => {
    setSkillTier(nextTier);
    activeTierRef.current = nextTier;
    if (mp.room && mp.room.hostId === mp.playerId) {
      mp.updatePlayer(playerName, playerColor, { skillTier: nextTier });
    }
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    engineRef.current?.audio.setMuted(next);
  };

  const handleTouchInput = useCallback((partial: Partial<CarInput>) => {
    engineRef.current?.audio.unlock();
    const resolved: Partial<CarInput> = { ...partial };
    if (autoGasRef.current && partial.brake === true) {
      resolved.throttle = false;
    } else if (autoGasRef.current && partial.brake === false) {
      resolved.throttle = true;
    }
    engineRef.current?.setInput(resolved);
    setActiveInput((prev) => ({ ...prev, ...resolved }));
  }, []);

  const handleToggleAutoGas = useCallback(() => {
    engineRef.current?.audio.unlock();
    setAutoGas((prev) => {
      const next = !prev;
      engineRef.current?.setInput({ throttle: next });
      setActiveInput((inp) => ({ ...inp, throttle: next }));
      return next;
    });
  }, []);

  const isHost = mp.room ? mp.room.hostId === mp.playerId : false;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#070514]">
      {/* Isolated Three.js WebGL Mount */}
      <div ref={canvasMountRef} className="fixed inset-0 w-full h-full" />

      {webglError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070514] p-6 text-center">
          <div className="max-w-md rounded-2xl bg-[#0e1226] border border-white/15 p-6 space-y-2">
            <h2 className="font-display text-xl font-bold text-white">
              Konteks WebGL Terhenti
            </h2>
            <p className="text-sm text-slate-300">
              Browser gagal mempertahankan akselerasi 3D WebGL. Muat ulang halaman untuk melanjutkan balapan.
            </p>
          </div>
        </div>
      )}

      {/* Lobby Overlay */}
      {screen === 'lobby' && (
        <LobbyModal
          connected={mp.connected}
          playerId={mp.playerId}
          playerName={playerName}
          playerColor={playerColor}
          withBots={withBots}
          skillTier={skillTier}
          progression={progression}
          room={mp.room}
          openRooms={mp.openRooms}
          error={mp.error}
          onNameChange={handleNameChange}
          onColorChange={handleColorChange}
          onWithBotsChange={handleWithBotsChange}
          onSkillTierChange={handleSkillTierChange}
          onCreateRoom={() => {
            engineRef.current?.audio.unlock();
            mp.createRoom(
              playerName,
              playerColor,
              withBots,
              skillTier,
              progression.level,
              progression.stageTitle,
            );
          }}
          onJoinRoom={(code) => {
            engineRef.current?.audio.unlock();
            mp.joinRoom(
              code,
              playerName,
              playerColor,
              progression.level,
              progression.stageTitle,
            );
          }}
          onStartRace={() => {
            engineRef.current?.audio.unlock();
            mp.startRace();
          }}
          onLeaveRoom={mp.leaveRoom}
          onRefreshRooms={mp.refreshRooms}
        />
      )}

      {/* Active Race HUD & Controls */}
      {(screen === 'racing' || screen === 'finished') && (
        <RaceHud
          hud={hud}
          minimapPath={minimapPath}
          roomCode={mp.room?.code ?? null}
          muted={muted}
          touchEnabled={touchEnabled}
          onResetPosition={() => engineRef.current?.resetPosition()}
          onToggleMute={handleToggleMute}
          onToggleTouch={() => setTouchEnabled((v) => !v)}
          nametagContainerRef={nametagContainerRef}
        />
      )}

      {screen === 'racing' && touchEnabled && (
        <MobileControls
          activeInput={activeInput}
          autoGas={autoGas}
          onToggleAutoGas={handleToggleAutoGas}
          onInputChange={handleTouchInput}
          onResetPosition={() => engineRef.current?.resetPosition()}
        />
      )}

      {/* Podium / Leaderboard */}
      {screen === 'finished' && (
        <LeaderboardModal
          entries={leaderboard}
          localPlayerId={mp.playerId}
          isHost={isHost}
          skillTier={mp.room?.skillTier ?? skillTier}
          earnedXp={earnedXp}
          leveledUp={leveledUp}
          progression={progression}
          onPlayAgain={() => mp.restartRoom()}
          onLeaveRoom={() => mp.leaveRoom()}
        />
      )}
    </div>
  );
}
