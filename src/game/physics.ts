import { SKILL_TIERS, SkillTier, TOTAL_LAPS } from '../shared/types';
import {
  BARRIER_HALF_WIDTH,
  CHECKPOINT_COUNT,
  NearestTrackResult,
  TrackData,
} from './track';

export interface CarInput {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  drift: boolean;
  nitro: boolean;
}

export interface CarPhysicsState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  speed: number;
  steerAngle: number;
  driftYaw: number;
  roll: number;
  pitch: number;
  wheelSpin: number;
  nitro: number; // 0..100
  nitroActive: boolean;
  drifting: boolean;
  braking: boolean;
  turboTimer: number;
  lap: number;
  nextCheckpoint: number; // 1..11, then 0 for start/finish line
  progress: number;
  finished: boolean;
  finishTimeMs: number | null;
  wrongWay: boolean;
  sampleHint: number;
  lastTurboPadId: number;
  turboPadCooldown: number;
}

export const FIXED_DT = 1 / 60;
const NORMAL_MAX_SPEED = 60; // ~216 km/h
const NITRO_MAX_SPEED = 84;  // ~302 km/h
const TURBO_MAX_SPEED = 92;  // ~331 km/h
const REVERSE_MAX_SPEED = -22;
const CAR_RADIUS = 1.35;

export function createCarPhysicsState(
  x: number,
  z: number,
  heading: number,
  sampleHint = 0,
): CarPhysicsState {
  return {
    x,
    y: 0,
    z,
    vx: 0,
    vz: 0,
    heading,
    speed: 0,
    steerAngle: 0,
    driftYaw: 0,
    roll: 0,
    pitch: 0,
    wheelSpin: 0,
    nitro: 50,
    nitroActive: false,
    drifting: false,
    braking: false,
    turboTimer: 0,
    lap: 1,
    nextCheckpoint: 1,
    progress: -0.02,
    finished: false,
    finishTimeMs: null,
    wrongWay: false,
    sampleHint,
    lastTurboPadId: -1,
    turboPadCooldown: 0,
  };
}

export interface StepEvents {
  hitTurboPad: boolean;
  lapCompleted: boolean;
  finishedRace: boolean;
}

export function stepCarPhysics(
  car: CarPhysicsState,
  input: CarInput,
  track: TrackData,
  canMove: boolean,
  elapsedRaceMs: number,
  dt: number = FIXED_DT,
  skillTier: SkillTier = 'menengah',
): StepEvents {
  const tier = SKILL_TIERS[skillTier] ?? SKILL_TIERS.menengah;
  const events: StepEvents = {
    hitTurboPad: false,
    lapCompleted: false,
    finishedRace: false,
  };

  if (car.turboPadCooldown > 0) {
    car.turboPadCooldown = Math.max(0, car.turboPadCooldown - dt);
  }
  if (car.turboTimer > 0) {
    car.turboTimer = Math.max(0, car.turboTimer - dt);
  }

  const steerDir = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const targetSteer = steerDir * 0.48;
  car.steerAngle += (targetSteer - car.steerAngle) * Math.min(1, dt * 14);

  if (!canMove) {
    car.braking = input.brake;
    car.nitroActive = false;
    car.drifting = false;
    return events;
  }

  // Determine Nitro & Turbo state
  const wantsNitro = input.nitro && car.nitro > 1.5 && (input.throttle || car.speed > 10);
  car.nitroActive = wantsNitro;
  if (wantsNitro) {
    car.nitro = Math.max(0, car.nitro - 28 * dt);
  } else {
    // Passive trickle regeneration scaled by skill tier
    car.nitro = Math.min(100, car.nitro + 3.2 * tier.nitroChargeMultiplier * dt);
  }

  const isTurbo = car.turboTimer > 0;
  let maxSpeed = NORMAL_MAX_SPEED * tier.speedMultiplier;
  if (isTurbo) maxSpeed = TURBO_MAX_SPEED * Math.max(1, tier.speedMultiplier);
  else if (car.nitroActive) maxSpeed = NITRO_MAX_SPEED * tier.speedMultiplier;

  // Determine Drift state
  const canDrift = input.drift && Math.abs(steerDir) > 0 && car.speed > 16;
  car.drifting = canDrift;
  if (canDrift) {
    car.nitro = Math.min(100, car.nitro + 24 * tier.nitroChargeMultiplier * dt);
  }

  // Longitudinal acceleration / braking
  let accel = 0;
  car.braking = false;

  if (input.throttle || car.nitroActive || isTurbo) {
    const baseAccel = isTurbo ? 62 : car.nitroActive ? 54 : 36;
    // Stronger launch torque at low speed
    const speedRatio = Math.max(0, car.speed / maxSpeed);
    accel += baseAccel * (1.25 - 0.55 * speedRatio);
  }

  if (input.brake) {
    if (car.speed > 2) {
      accel -= 58;
      car.braking = true;
    } else {
      accel -= 24; // Reverse gear
      car.braking = true;
    }
  }

  // Rolling drag when coasting
  if (!input.throttle && !input.brake && !car.nitroActive && !isTurbo) {
    car.speed *= Math.pow(0.45, dt);
    if (Math.abs(car.speed) < 0.15) car.speed = 0;
  } else {
    car.speed += accel * dt;
  }

  // Soft speed cap (allow gentle bleed down after turbo expires)
  if (car.speed > maxSpeed) {
    car.speed = Math.max(maxSpeed, car.speed - 28 * dt);
  }
  if (car.speed < REVERSE_MAX_SPEED) {
    car.speed = REVERSE_MAX_SPEED;
  }

  // Steering angular velocity (responsive from standstill and crisp at speed)
  const absSpeed = Math.abs(car.speed);
  const speedCurve = Math.max(0.28, Math.min(1, absSpeed / 8));
  const highSpeedDamp = 1 - 0.18 * Math.min(1, absSpeed / NORMAL_MAX_SPEED);
  const steerResponse = speedCurve * highSpeedDamp;
  const turnRate = car.drifting ? 2.85 : 2.25;
  const reverseSign = car.speed < -0.5 ? -1 : 1;
  car.heading += steerDir * turnRate * steerResponse * reverseSign * dt;

  // Lateral velocity blend (arcade grip vs drift slide)
  const fx = Math.sin(car.heading);
  const fz = Math.cos(car.heading);
  const targetVx = fx * car.speed;
  const targetVz = fz * car.speed;

  const grip = (car.drifting ? 3.8 : 9.5) * tier.gripMultiplier;
  const gripFactor = 1 - Math.exp(-grip * dt);
  car.vx += (targetVx - car.vx) * gripFactor;
  car.vz += (targetVz - car.vz) * gripFactor;

  // Integrate position
  car.x += car.vx * dt;
  car.z += car.vz * dt;

  // Visual body tilt (drift yaw, body roll, pitch)
  const targetDriftYaw = car.drifting ? steerDir * 0.34 : steerDir * 0.05 * steerResponse;
  car.driftYaw += (targetDriftYaw - car.driftYaw) * Math.min(1, dt * 10);

  const targetRoll = -steerDir * 0.065 * steerResponse * (car.drifting ? 1.45 : 1.0);
  car.roll += (targetRoll - car.roll) * Math.min(1, dt * 10);

  const targetPitch = car.braking ? 0.045 : (car.nitroActive || isTurbo ? -0.045 : input.throttle ? -0.02 : 0);
  car.pitch += (targetPitch - car.pitch) * Math.min(1, dt * 8);

  car.wheelSpin += (car.speed / 0.36) * dt;

  // Track boundary / barrier collision + sliding
  const nearest: NearestTrackResult = track.nearestTrackPoint(car.x, car.z, car.sampleHint);
  car.sampleHint = nearest.sampleIndex;

  const maxLateral = BARRIER_HALF_WIDTH - CAR_RADIUS;
  if (Math.abs(nearest.lateral) > maxLateral) {
    const sign = Math.sign(nearest.lateral);
    const clampedLat = maxLateral * sign;
    car.x = nearest.px + nearest.rx * clampedLat;
    car.z = nearest.pz + nearest.rz * clampedLat;

    // Project velocity onto track forward tangent for smooth wall-sliding
    const forwardDot = car.vx * nearest.tx + car.vz * nearest.tz;
    car.vx = nearest.tx * forwardDot * tier.wallRetention;
    car.vz = nearest.tz * forwardDot * tier.wallRetention;
    car.speed = Math.sign(car.speed) * Math.hypot(car.vx, car.vz);

    // Nudge heading gently toward tangent so car never stays wedged perpendicular
    let diff = nearest.heading - car.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    car.heading += diff * 0.14;
  }

  // Check Turbo Pads
  for (const pad of track.turboPads) {
    const dx = car.x - pad.x;
    const dz = car.z - pad.z;
    if (dx * dx + dz * dz < pad.radius * pad.radius) {
      if (car.turboPadCooldown <= 0 || car.lastTurboPadId !== pad.id) {
        car.turboTimer = 1.35;
        car.speed = Math.max(car.speed, TURBO_MAX_SPEED * 0.92);
        car.nitro = Math.min(100, car.nitro + 14);
        car.lastTurboPadId = pad.id;
        car.turboPadCooldown = 1.0;
        events.hitTurboPad = true;
      }
      break;
    }
  }

  // Wrong-way detection
  const headingDot = fx * nearest.tx + fz * nearest.tz;
  car.wrongWay = headingDot < -0.35 && car.speed > 6;

  // Sequential Checkpoint & Lap Progression
  if (!car.finished) {
    const t = nearest.t;
    if (car.nextCheckpoint > 0) {
      const targetT = car.nextCheckpoint / CHECKPOINT_COUNT;
      if (t >= targetT && t < targetT + 0.16) {
        car.nextCheckpoint = (car.nextCheckpoint + 1) % CHECKPOINT_COUNT;
      }
    } else {
      // nextCheckpoint === 0 means all 1..11 passed; crossing finish line (t in [0, 0.15]) completes lap
      if (t >= 0 && t < 0.15) {
        if (car.lap < TOTAL_LAPS) {
          car.lap += 1;
          car.nextCheckpoint = 1;
          events.lapCompleted = true;
        } else {
          car.finished = true;
          car.finishTimeMs = elapsedRaceMs;
          events.finishedRace = true;
        }
      }
    }

    // Compute smooth monotonic progress
    let lapFrac = t;
    if (car.nextCheckpoint === 1 && t > 0.82) {
      lapFrac = t - 1.0;
    } else if (car.nextCheckpoint > 6 && t < 0.15) {
      lapFrac = 1.0 + t;
    }
    car.progress = car.finished ? TOTAL_LAPS + 1 : (car.lap - 1) + lapFrac;
  }

  return events;
}

export function resetCarToCheckpoint(car: CarPhysicsState, track: TrackData): void {
  const safeCp = (car.nextCheckpoint - 1 + CHECKPOINT_COUNT) % CHECKPOINT_COUNT;
  const pos = track.getCheckpointPos(safeCp);
  car.x = pos.x;
  car.z = pos.z;
  car.heading = pos.heading;
  car.vx = 0;
  car.vz = 0;
  car.speed = 0;
  car.driftYaw = 0;
  car.roll = 0;
  car.pitch = 0;
  car.wrongWay = false;
}

export function resolveCarCollisions(cars: CarPhysicsState[]): void {
  const minDist = CAR_RADIUS * 2.05;
  const minDistSq = minDist * minDist;

  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > 0.0001 && d2 < minDistSq) {
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const nz = dz / d;
        const overlap = (minDist - d) * 0.5;

        a.x -= nx * overlap;
        a.z -= nz * overlap;
        b.x += nx * overlap;
        b.z += nz * overlap;

        // Soft elastic impulse
        const rvx = b.vx - a.vx;
        const rvz = b.vz - a.vz;
        const relVel = rvx * nx + rvz * nz;
        if (relVel < 0) {
          const impulse = -relVel * 0.65;
          a.vx -= nx * impulse;
          a.vz -= nz * impulse;
          b.vx += nx * impulse;
          b.vz += nz * impulse;
        }
      }
    }
  }
}
