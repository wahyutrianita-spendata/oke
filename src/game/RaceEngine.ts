import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import {
  CAR_COLORS,
  CarColorId,
  LeaderboardEntry,
  MAX_PLAYERS,
  RacerTelemetry,
  RoomPlayer,
  SKILL_TIERS,
  SkillTier,
  TOTAL_LAPS,
} from '../shared/types';
import { ArcadeAudioEngine } from './audio';
import { BotProfile, computeBotInput } from './aiBot';
import { CarVisuals, createSportCarModel } from './carModel';
import { RaceParticleSystem } from './particles';
import {
  CarInput,
  CarPhysicsState,
  createCarPhysicsState,
  FIXED_DT,
  resetCarToCheckpoint,
  resolveCarCollisions,
  stepCarPhysics,
} from './physics';
import { buildNeonCityTrack, TrackData } from './track';

export interface HudSnapshot {
  kmh: number;
  nitro: number;
  nitroActive: boolean;
  drifting: boolean;
  turboActive: boolean;
  lap: number;
  totalLaps: number;
  rank: number;
  totalRacers: number;
  raceTimeMs: number;
  wrongWay: boolean;
  countdownText: string | null;
  minimapRacers: Array<{
    id: string;
    x: number;
    y: number;
    colorHex: string;
    isLocal: boolean;
  }>;
}

export interface NametagScreenPos {
  id: string;
  name: string;
  colorHex: string;
  isBot: boolean;
  rank: number;
  x: number;
  y: number;
  visible: boolean;
}

interface RemoteCarEntry {
  id: string;
  name: string;
  color: CarColorId;
  visuals: CarVisuals;
  targetX: number;
  targetZ: number;
  targetHeading: number;
  targetDriftYaw: number;
  targetSteer: number;
  currentX: number;
  currentZ: number;
  currentHeading: number;
  currentDriftYaw: number;
  currentSteer: number;
  wheelSpin: number;
  speed: number;
  braking: boolean;
  nitroActive: boolean;
  drifting: boolean;
  progress: number;
  lap: number;
  finished: boolean;
  finishTimeMs: number | null;
}

interface BotCarEntry {
  id: string;
  name: string;
  color: CarColorId;
  physics: CarPhysicsState;
  visuals: CarVisuals;
  profile: BotProfile;
}

const _projVec = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camPos = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const diff = wrapAngle(target - current);
  return current + diff * (1 - Math.exp(-lambda * dt));
}

export class RaceEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private isSoftwareGl: boolean;

  private track: TrackData;
  private particles: RaceParticleSystem;
  public readonly audio = new ArcadeAudioEngine();

  private localId = 'local';
  private localName = 'Pembalap';
  private localColor: CarColorId = 'cyan';
  private localCar: CarPhysicsState;
  private localVisuals: CarVisuals;

  private remoteCars = new Map<string, RemoteCarEntry>();
  private botCars: BotCarEntry[] = [];

  private input: CarInput = {
    throttle: false,
    brake: false,
    left: false,
    right: false,
    drift: false,
    nitro: false,
  };

  private mode: 'lobby' | 'countdown' | 'racing' | 'finished' = 'lobby';
  private skillTier: SkillTier = 'menengah';
  private raceStartAt = 0;
  private lastCountdownBeep = -1;
  private lastTurboSoundAt = 0;

  private camHeading = 0;
  private camFov = 62;
  private lobbyOrbitAngle = 0.55;

  private frameId = 0;
  private destroyed = false;
  private lastTimeMs = 0;
  private accumulator = 0;
  private hudEmitAccum = 0;
  private netEmitAccum = 0;

  private minimapBounds = { minX: -240, minZ: -200, span: 500 };

  public onHudUpdate?: (hud: HudSnapshot) => void;
  public onNametagsUpdate?: (tags: NametagScreenPos[]) => void;
  public onLocalStateEmit?: (
    state: Omit<RacerTelemetry, 'id' | 'name' | 'color' | 'isBot' | 'level' | 'stageTitle'>,
  ) => void;
  public onSoloFinish?: (leaderboard: LeaderboardEntry[]) => void;

  constructor(container: HTMLElement) {
    this.container = container;
    this.isSoftwareGl = detectSoftwareGl();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0c0721);
    this.scene.fog = new THREE.FogExp2(0x110828, 0.0024);

    // Environment reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Camera
    this.camera = new THREE.PerspectiveCamera(62, width / height, 0.5, 1100);

    // 3-Point Neon Night Lighting Rig
    const hemi = new THREE.HemisphereLight(0x818cf8, 0x1e1b4b, 0.9);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 1.5);
    keyLight.position.set(80, 120, 60);
    if (!this.isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      const d = 160;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.camera.near = 10;
      keyLight.shadow.camera.far = 360;
      keyLight.shadow.bias = -0.0005;
    }
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xd946ef, 0.85);
    rimLight.position.set(-90, 50, -80);
    this.scene.add(rimLight);

    // Build Procedural Neon Track
    this.track = buildNeonCityTrack(this.renderer);
    this.scene.add(this.track.group);

    // Compute minimap normalization bounds matching track.ts
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const s of this.track.samples) {
      if (s.x < minX) minX = s.x;
      if (s.x > maxX) maxX = s.x;
      if (s.z < minZ) minZ = s.z;
      if (s.z > maxZ) maxZ = s.z;
    }
    this.minimapBounds = {
      minX,
      minZ,
      span: Math.max(maxX - minX, maxZ - minZ) || 1,
    };

    // Particles
    this.particles = new RaceParticleSystem();
    this.scene.add(this.particles.group);

    // Local Player Car
    const spawn = this.track.getSpawnTransform(0);
    this.localCar = createCarPhysicsState(spawn.x, spawn.z, spawn.heading, this.track.samples.length - 10);
    this.localVisuals = createSportCarModel(this.localColor);
    this.localVisuals.root.position.set(spawn.x, 0, spawn.z);
    this.localVisuals.root.rotation.y = spawn.heading;
    this.scene.add(this.localVisuals.root);
    this.camHeading = spawn.heading;

    // Post-processing Bloom (GPU only)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.48, // crisp neon glow without washing out UI
        0.35,
        0.78,
      );
      this.composer.addPass(this.bloomPass);
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.handleResize);
    this.lastTimeMs = performance.now();
    this.tick();
  }

  public getMinimapPathPoints(): { x: number; y: number }[] {
    return this.track.minimapPoints;
  }

  public setLocalIdentity(id: string, name: string, color: CarColorId): void {
    this.localId = id;
    this.localName = name;
    this.localColor = color;
    this.localVisuals.setColor(color);
  }

  public setInput(partial: Partial<CarInput>): void {
    Object.assign(this.input, partial);
  }

  public resetPosition(): void {
    if (this.mode !== 'racing') return;
    resetCarToCheckpoint(this.localCar, this.track);
    this.camHeading = this.localCar.heading;
  }

  public enterLobbyMode(): void {
    this.mode = 'lobby';
    this.clearBots();
    this.clearRemotes();
    const spawn = this.track.getSpawnTransform(0);
    this.localCar = createCarPhysicsState(spawn.x, spawn.z, spawn.heading, this.track.samples.length - 10);
    this.localVisuals.root.position.set(spawn.x, 0, spawn.z);
    this.localVisuals.root.rotation.y = spawn.heading;
    this.localVisuals.updateVisuals({
      wheelSpin: 0,
      steerAngle: 0,
      braking: false,
      nitroActive: false,
      drifting: false,
      roll: 0,
      pitch: 0,
      driftYaw: 0,
    });
    this.audio.updateCarSound({ active: false, speedRatio: 0, drifting: false, nitroActive: false });
  }

  public startRace(params: {
    players: RoomPlayer[];
    localPlayerId: string;
    raceStartAt: number;
    withBots: boolean;
    skillTier: SkillTier;
  }): void {
    this.localId = params.localPlayerId;
    this.skillTier = params.skillTier;
    const localSlot = params.players.find((p) => p.id === params.localPlayerId)?.slot ?? 0;

    // Reset local car at assigned grid slot
    const spawn = this.track.getSpawnTransform(localSlot);
    this.localCar = createCarPhysicsState(
      spawn.x,
      spawn.z,
      spawn.heading,
      this.track.samples.length - 10,
    );
    this.localVisuals.root.position.set(spawn.x, 0, spawn.z);
    this.localVisuals.root.rotation.y = spawn.heading;
    this.camHeading = spawn.heading;

    // Reset remotes
    this.clearRemotes();
    for (const p of params.players) {
      if (p.id === params.localPlayerId) {
        this.localName = p.name;
        this.localColor = p.color;
        this.localVisuals.setColor(p.color);
      } else {
        const rSpawn = this.track.getSpawnTransform(p.slot);
        this.ensureRemoteCar(p.id, p.name, p.color, rSpawn.x, rSpawn.z, rSpawn.heading);
      }
    }

    // Spawn AI bots in remaining grid slots if enabled
    this.clearBots();
    if (params.withBots) {
      const usedSlots = new Set(params.players.map((p) => p.slot));
      const botNames = ['Vortex AI', 'Nebula AI', 'Apex AI'];
      const botColors: CarColorId[] = CAR_COLORS.map((c) => c.id).filter((id) => id !== this.localColor);
      let botIdx = 0;

      const tierCfg = SKILL_TIERS[params.skillTier] ?? SKILL_TIERS.menengah;

      for (let slot = 0; slot < MAX_PLAYERS; slot++) {
        if (usedSlots.has(slot)) continue;
        const bSpawn = this.track.getSpawnTransform(slot);
        const bColor = botColors[botIdx % botColors.length];
        const bName = botNames[botIdx % botNames.length];
        const visuals = createSportCarModel(bColor);
        visuals.root.position.set(bSpawn.x, 0, bSpawn.z);
        visuals.root.rotation.y = bSpawn.heading;
        this.scene.add(visuals.root);

        this.botCars.push({
          id: `bot_${slot}`,
          name: bName,
          color: bColor,
          physics: createCarPhysicsState(bSpawn.x, bSpawn.z, bSpawn.heading, this.track.samples.length - 10),
          visuals,
          profile: {
            lateralBias: (botIdx - 1) * 2.6,
            skillFactor: tierCfg.botSkillBase + botIdx * tierCfg.botSkillStep,
          },
        });
        botIdx++;
      }
    }

    this.mode = 'countdown';
    this.raceStartAt = params.raceStartAt;
    this.lastCountdownBeep = -1;
  }

  public applyRemoteSync(racers: RacerTelemetry[]): void {
    const activeIds = new Set<string>();
    for (const r of racers) {
      if (r.id === this.localId) continue;
      activeIds.add(r.id);
      const entry = this.ensureRemoteCar(r.id, r.name, r.color, r.x, r.z, r.heading);
      entry.name = r.name;
      if (entry.color !== r.color) {
        entry.color = r.color;
        entry.visuals.setColor(r.color);
      }
      entry.targetX = r.x;
      entry.targetZ = r.z;
      entry.targetHeading = r.heading;
      entry.targetDriftYaw = r.driftYaw;
      entry.targetSteer = r.steer;
      entry.speed = r.speed;
      entry.braking = r.braking;
      entry.nitroActive = r.nitroActive;
      entry.drifting = r.drifting;
      entry.progress = r.progress;
      entry.lap = r.lap;
      entry.finished = r.finished;
      entry.finishTimeMs = r.finishTimeMs;
    }

    for (const [id, entry] of this.remoteCars.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(entry.visuals.root);
        entry.visuals.dispose();
        this.remoteCars.delete(id);
      }
    }
  }

  public setFinished(): void {
    this.mode = 'finished';
    this.audio.updateCarSound({ active: false, speedRatio: 0, drifting: false, nitroActive: false });
  }

  private ensureRemoteCar(
    id: string,
    name: string,
    color: CarColorId,
    x: number,
    z: number,
    heading: number,
  ): RemoteCarEntry {
    const existing = this.remoteCars.get(id);
    if (existing) return existing;

    const visuals = createSportCarModel(color);
    visuals.root.position.set(x, 0, z);
    visuals.root.rotation.y = heading;
    this.scene.add(visuals.root);

    const entry: RemoteCarEntry = {
      id,
      name,
      color,
      visuals,
      targetX: x,
      targetZ: z,
      targetHeading: heading,
      targetDriftYaw: 0,
      targetSteer: 0,
      currentX: x,
      currentZ: z,
      currentHeading: heading,
      currentDriftYaw: 0,
      currentSteer: 0,
      wheelSpin: 0,
      speed: 0,
      braking: false,
      nitroActive: false,
      drifting: false,
      progress: 0,
      lap: 1,
      finished: false,
      finishTimeMs: null,
    };
    this.remoteCars.set(id, entry);
    return entry;
  }

  private clearRemotes(): void {
    for (const entry of this.remoteCars.values()) {
      this.scene.remove(entry.visuals.root);
      entry.visuals.dispose();
    }
    this.remoteCars.clear();
  }

  private clearBots(): void {
    for (const bot of this.botCars) {
      this.scene.remove(bot.visuals.root);
      bot.visuals.dispose();
    }
    this.botCars = [];
  }

  private handleResize = (): void => {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(width, height);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.destroyed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.destroyed) return;

    const nowMs = performance.now();
    const frameDt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTimeMs) / 1000));
    this.lastTimeMs = nowMs;

    this.track.update(nowMs * 0.001);

    // Countdown handling
    let countdownText: string | null = null;
    if (this.mode === 'countdown') {
      const remainMs = this.raceStartAt - Date.now();
      if (remainMs <= 0) {
        this.mode = 'racing';
        countdownText = 'GO!';
        if (this.lastCountdownBeep !== 0) {
          this.lastCountdownBeep = 0;
          this.audio.playCountdownBeep(true);
        }
      } else {
        const sec = Math.ceil(remainMs / 1000);
        countdownText = String(Math.min(3, Math.max(1, sec)));
        if (this.lastCountdownBeep !== sec) {
          this.lastCountdownBeep = sec;
          this.audio.playCountdownBeep(false);
        }
      }
    } else if (this.mode === 'racing') {
      const sinceGo = Date.now() - this.raceStartAt;
      if (sinceGo >= 0 && sinceGo < 850) {
        countdownText = 'GO!';
      }
    }

    // Fixed-timestep physics updates
    if (this.mode === 'racing' || this.mode === 'countdown' || this.mode === 'finished') {
      this.accumulator += frameDt;
      const canMove = this.mode === 'racing';
      const elapsedRaceMs = Math.max(0, Date.now() - this.raceStartAt);

      while (this.accumulator >= FIXED_DT) {
        this.accumulator -= FIXED_DT;

        const localInput: CarInput = this.localCar.finished
          ? { throttle: false, brake: true, left: false, right: false, drift: false, nitro: false }
          : this.input;

        const events = stepCarPhysics(
          this.localCar,
          localInput,
          this.track,
          canMove,
          elapsedRaceMs,
          FIXED_DT,
          this.skillTier,
        );

        if (events.hitTurboPad && nowMs - this.lastTurboSoundAt > 500) {
          this.lastTurboSoundAt = nowMs;
          this.audio.playTurboPad();
        }
        if (events.lapCompleted) {
          this.audio.playLapChime(false);
        }
        if (events.finishedRace) {
          this.audio.playLapChime(true);
        }

        // Step local AI bots
        const allPhysics: CarPhysicsState[] = [this.localCar];
        for (const bot of this.botCars) {
          const bInput = computeBotInput(bot.physics, bot.profile, this.track);
          stepCarPhysics(bot.physics, bInput, this.track, canMove, elapsedRaceMs, FIXED_DT, this.skillTier);
          allPhysics.push(bot.physics);
        }

        if (canMove) {
          resolveCarCollisions(allPhysics);
        }
      }
    }

    // Update Local Car Visuals & Particles
    this.localVisuals.root.position.set(this.localCar.x, this.localCar.y, this.localCar.z);
    this.localVisuals.root.rotation.y = this.localCar.heading;
    this.localVisuals.updateVisuals({
      wheelSpin: this.localCar.wheelSpin,
      steerAngle: this.localCar.steerAngle,
      braking: this.localCar.braking,
      nitroActive: this.localCar.nitroActive || this.localCar.turboTimer > 0,
      drifting: this.localCar.drifting,
      roll: this.localCar.roll,
      pitch: this.localCar.pitch,
      driftYaw: this.localCar.driftYaw,
    });

    if (this.mode === 'racing') {
      if (this.localCar.nitroActive || this.localCar.turboTimer > 0) {
        this.particles.spawnNitroFlame(
          this.localCar.x,
          this.localCar.y,
          this.localCar.z,
          this.localCar.heading,
          this.localCar.driftYaw,
          this.localCar.speed,
        );
      }
      if (this.localCar.drifting) {
        this.particles.spawnDriftSmoke(
          this.localCar.x,
          this.localCar.y,
          this.localCar.z,
          this.localCar.heading,
          this.localCar.driftYaw,
        );
      }
    }

    // Update Bot Car Visuals & Particles
    for (const bot of this.botCars) {
      bot.visuals.root.position.set(bot.physics.x, bot.physics.y, bot.physics.z);
      bot.visuals.root.rotation.y = bot.physics.heading;
      bot.visuals.updateVisuals({
        wheelSpin: bot.physics.wheelSpin,
        steerAngle: bot.physics.steerAngle,
        braking: bot.physics.braking,
        nitroActive: bot.physics.nitroActive || bot.physics.turboTimer > 0,
        drifting: bot.physics.drifting,
        roll: bot.physics.roll,
        pitch: bot.physics.pitch,
        driftYaw: bot.physics.driftYaw,
      });
      if (bot.physics.nitroActive || bot.physics.turboTimer > 0) {
        this.particles.spawnNitroFlame(
          bot.physics.x,
          bot.physics.y,
          bot.physics.z,
          bot.physics.heading,
          bot.physics.driftYaw,
          bot.physics.speed,
        );
      }
      if (bot.physics.drifting) {
        this.particles.spawnDriftSmoke(
          bot.physics.x,
          bot.physics.y,
          bot.physics.z,
          bot.physics.heading,
          bot.physics.driftYaw,
        );
      }
    }

    // Smooth Exponential Interpolation for Remote Multiplayer Cars
    const interpFactor = 1 - Math.exp(-15 * frameDt);
    for (const r of this.remoteCars.values()) {
      r.currentX += (r.targetX - r.currentX) * interpFactor;
      r.currentZ += (r.targetZ - r.currentZ) * interpFactor;
      r.currentHeading = dampAngle(r.currentHeading, r.targetHeading, 14, frameDt);
      r.currentDriftYaw += (r.targetDriftYaw - r.currentDriftYaw) * interpFactor;
      r.currentSteer += (r.targetSteer - r.currentSteer) * interpFactor;
      r.wheelSpin += (r.speed / 0.36) * frameDt;

      r.visuals.root.position.set(r.currentX, 0, r.currentZ);
      r.visuals.root.rotation.y = r.currentHeading;
      r.visuals.updateVisuals({
        wheelSpin: r.wheelSpin,
        steerAngle: r.currentSteer,
        braking: r.braking,
        nitroActive: r.nitroActive,
        drifting: r.drifting,
        roll: 0,
        pitch: 0,
        driftYaw: r.currentDriftYaw,
      });

      if (r.nitroActive) {
        this.particles.spawnNitroFlame(
          r.currentX,
          0,
          r.currentZ,
          r.currentHeading,
          r.currentDriftYaw,
          r.speed,
        );
      }
      if (r.drifting) {
        this.particles.spawnDriftSmoke(
          r.currentX,
          0,
          r.currentZ,
          r.currentHeading,
          r.currentDriftYaw,
        );
      }
    }

    this.particles.update(frameDt);

    // Update Audio
    this.audio.updateCarSound({
      active: this.mode === 'racing' && !this.localCar.finished,
      speedRatio: Math.abs(this.localCar.speed) / 60,
      drifting: this.localCar.drifting,
      nitroActive: this.localCar.nitroActive || this.localCar.turboTimer > 0,
    });

    // Update Camera
    this.updateCamera(frameDt);

    // Render Scene
    if (this.isSoftwareGl || !this.composer) {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.composer.render();
    }

    // Update Floating Nametag Screen Coordinates
    this.emitNametags();

    // Throttled Network Telemetry Emit (20 Hz)
    this.netEmitAccum += frameDt;
    if ((this.mode === 'racing' || this.mode === 'countdown') && this.netEmitAccum >= 0.05) {
      this.netEmitAccum = 0;
      this.onLocalStateEmit?.({
        x: Number(this.localCar.x.toFixed(2)),
        y: 0,
        z: Number(this.localCar.z.toFixed(2)),
        heading: Number(this.localCar.heading.toFixed(3)),
        driftYaw: Number(this.localCar.driftYaw.toFixed(3)),
        speed: Number(this.localCar.speed.toFixed(2)),
        steer: Number(this.localCar.steerAngle.toFixed(3)),
        drifting: this.localCar.drifting,
        nitroActive: this.localCar.nitroActive || this.localCar.turboTimer > 0,
        braking: this.localCar.braking,
        lap: this.localCar.lap,
        checkpoint: this.localCar.nextCheckpoint,
        progress: Number(this.localCar.progress.toFixed(4)),
        finished: this.localCar.finished,
        finishTimeMs: this.localCar.finishTimeMs,
      });

      // Solo + Bots automatic finish check (when no remote human players exist)
      if (this.remoteCars.size === 0 && this.localCar.finished && this.mode === 'racing') {
        this.mode = 'finished';
        this.onSoloFinish?.(this.computeFullLeaderboard());
      }
    }

    // Throttled HUD Snapshot Emit (20 Hz)
    this.hudEmitAccum += frameDt;
    if (this.hudEmitAccum >= 0.05) {
      this.hudEmitAccum = 0;
      this.emitHudSnapshot(countdownText);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private updateCamera(dt: number): void {
    if (this.mode === 'lobby') {
      this.lobbyOrbitAngle += dt * 0.35;
      const dist = 7.4;
      const cx = this.localCar.x + Math.sin(this.lobbyOrbitAngle) * dist;
      const cz = this.localCar.z + Math.cos(this.lobbyOrbitAngle) * dist;
      this.camera.position.set(cx, 2.6, cz);
      this.camera.lookAt(this.localCar.x, 0.75, this.localCar.z);
      if (Math.abs(this.camFov - 52) > 0.1) {
        this.camFov = THREE.MathUtils.damp(this.camFov, 52, 6, dt);
        this.camera.fov = this.camFov;
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    // Dynamic 3rd-Person Chase Camera with slight turn lag + FOV boost + Nitro shake
    this.camHeading = dampAngle(this.camHeading, this.localCar.heading, 6.2, dt);

    const speedRatio = Math.min(1.4, Math.abs(this.localCar.speed) / 60);
    const boostActive = this.localCar.nitroActive || this.localCar.turboTimer > 0;

    const targetFov = boostActive ? 82 : 62 + speedRatio * 8;
    this.camFov = THREE.MathUtils.damp(this.camFov, targetFov, 6.5, dt);
    this.camera.fov = this.camFov;
    this.camera.updateProjectionMatrix();

    const followDist = 8.4 - (boostActive ? 0.6 : 0);
    const followHeight = 3.35;

    const targetCamX = this.localCar.x - Math.sin(this.camHeading) * followDist;
    const targetCamZ = this.localCar.z - Math.cos(this.camHeading) * followDist;

    _camPos.set(targetCamX, followHeight, targetCamZ);
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camPos.x, 12, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camPos.y, 10, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camPos.z, 12, dt);

    if (boostActive && this.mode === 'racing') {
      const shake = 0.09;
      this.camera.position.x += (Math.random() - 0.5) * shake;
      this.camera.position.y += (Math.random() - 0.5) * shake * 0.7;
    }

    const lookAhead = 7.0;
    _camTarget.set(
      this.localCar.x + Math.sin(this.localCar.heading) * lookAhead,
      1.15,
      this.localCar.z + Math.cos(this.localCar.heading) * lookAhead,
    );
    this.camera.lookAt(_camTarget);
  }

  private computeFullLeaderboard(): LeaderboardEntry[] {
    const entries: LeaderboardEntry[] = [
      {
        id: this.localId,
        name: this.localName,
        color: this.localColor,
        isBot: false,
        rank: 1,
        finished: this.localCar.finished,
        finishTimeMs: this.localCar.finishTimeMs,
        progress: this.localCar.progress,
      },
    ];

    for (const r of this.remoteCars.values()) {
      entries.push({
        id: r.id,
        name: r.name,
        color: r.color,
        isBot: false,
        rank: 1,
        finished: r.finished,
        finishTimeMs: r.finishTimeMs,
        progress: r.progress,
      });
    }

    for (const b of this.botCars) {
      entries.push({
        id: b.id,
        name: b.name,
        color: b.color,
        isBot: true,
        rank: 1,
        finished: b.physics.finished,
        finishTimeMs: b.physics.finishTimeMs,
        progress: b.physics.progress,
      });
    }

    entries.sort((a, b) => {
      if (a.finished && b.finished) return (a.finishTimeMs ?? 0) - (b.finishTimeMs ?? 0);
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });

    entries.forEach((e, idx) => {
      e.rank = idx + 1;
    });
    return entries;
  }

  private emitHudSnapshot(countdownText: string | null): void {
    if (!this.onHudUpdate) return;
    const leaderboard = this.computeFullLeaderboard();
    const localRank = leaderboard.find((e) => e.id === this.localId)?.rank ?? 1;

    const toMinimap = (wx: number, wz: number) => ({
      x: (wx - this.minimapBounds.minX) / this.minimapBounds.span,
      y: (wz - this.minimapBounds.minZ) / this.minimapBounds.span,
    });

    const getColorHex = (id: CarColorId) =>
      CAR_COLORS.find((c) => c.id === id)?.hex ?? '#06b6d4';

    const minimapRacers = [
      {
        id: this.localId,
        ...toMinimap(this.localCar.x, this.localCar.z),
        colorHex: getColorHex(this.localColor),
        isLocal: true,
      },
    ];

    for (const r of this.remoteCars.values()) {
      minimapRacers.push({
        id: r.id,
        ...toMinimap(r.currentX, r.currentZ),
        colorHex: getColorHex(r.color),
        isLocal: false,
      });
    }

    for (const b of this.botCars) {
      minimapRacers.push({
        id: b.id,
        ...toMinimap(b.physics.x, b.physics.z),
        colorHex: getColorHex(b.color),
        isLocal: false,
      });
    }

    const raceTimeMs =
      this.mode === 'racing'
        ? Math.max(0, Date.now() - this.raceStartAt)
        : this.localCar.finishTimeMs ?? 0;

    this.onHudUpdate({
      kmh: Math.round(Math.abs(this.localCar.speed) * 3.6),
      nitro: Math.round(this.localCar.nitro),
      nitroActive: this.localCar.nitroActive,
      drifting: this.localCar.drifting,
      turboActive: this.localCar.turboTimer > 0,
      lap: Math.min(TOTAL_LAPS, this.localCar.lap),
      totalLaps: TOTAL_LAPS,
      rank: localRank,
      totalRacers: leaderboard.length,
      raceTimeMs,
      wrongWay: this.localCar.wrongWay,
      countdownText,
      minimapRacers,
    });
  }

  private emitNametags(): void {
    if (!this.onNametagsUpdate) return;
    if (this.mode === 'lobby') {
      this.onNametagsUpdate([]);
      return;
    }

    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    const leaderboard = this.computeFullLeaderboard();
    const rankMap = new Map(leaderboard.map((e) => [e.id, e.rank]));

    const tags: NametagScreenPos[] = [];

    const projectCar = (
      id: string,
      name: string,
      color: CarColorId,
      isBot: boolean,
      wx: number,
      wz: number,
    ) => {
      _projVec.set(wx, 2.25, wz);
      _projVec.project(this.camera);

      // Behind camera or too far
      if (_projVec.z > 1 || _projVec.z < -1) return;
      const dist = this.camera.position.distanceTo(_projVec.set(wx, 2.25, wz));
      if (dist > 165) return;

      // Re-project after distance check
      _projVec.set(wx, 2.25, wz).project(this.camera);
      const sx = (_projVec.x * 0.5 + 0.5) * width;
      const sy = (-_projVec.y * 0.5 + 0.5) * height;
      if (sx < -60 || sx > width + 60 || sy < -40 || sy > height + 40) return;

      const colorHex = CAR_COLORS.find((c) => c.id === color)?.hex ?? '#06b6d4';
      tags.push({
        id,
        name,
        colorHex,
        isBot,
        rank: rankMap.get(id) ?? 1,
        x: sx,
        y: sy,
        visible: true,
      });
    };

    for (const r of this.remoteCars.values()) {
      projectCar(r.id, r.name, r.color, false, r.currentX, r.currentZ);
    }
    for (const b of this.botCars) {
      projectCar(b.id, b.name, b.color, true, b.physics.x, b.physics.z);
    }

    this.onNametagsUpdate(tags);
  }

  public dispose(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);

    this.audio.dispose();
    this.track.dispose();
    this.particles.dispose();
    this.localVisuals.dispose();
    this.clearRemotes();
    this.clearBots();

    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
