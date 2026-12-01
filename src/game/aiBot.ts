import { CarInput, CarPhysicsState } from './physics';
import { TrackData } from './track';

export interface BotProfile {
  lateralBias: number;
  skillFactor: number; // 0.86..0.98
}

export function computeBotInput(
  car: CarPhysicsState,
  bot: BotProfile,
  track: TrackData,
): CarInput {
  const nearest = track.nearestTrackPoint(car.x, car.z, car.sampleHint);
  const totalSamples = track.samples.length;

  // Look ahead 16 samples (~40m) along spline
  const lookIdx = (nearest.sampleIndex + 16) % totalSamples;
  const targetSample = track.samples[lookIdx];

  const tx = targetSample.x + targetSample.rx * bot.lateralBias;
  const tz = targetSample.z + targetSample.rz * bot.lateralBias;

  const dx = tx - car.x;
  const dz = tz - car.z;
  const desiredHeading = Math.atan2(dx, dz);

  let diff = desiredHeading - car.heading;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;

  const left = diff > 0.06;
  const right = diff < -0.06;
  const sharpTurn = Math.abs(diff) > 0.42;

  return {
    throttle: !car.finished && (car.speed < 58 * bot.skillFactor || !sharpTurn),
    brake: car.finished || (sharpTurn && car.speed > 44),
    left,
    right,
    drift: sharpTurn && car.speed > 28,
    nitro: !car.finished && Math.abs(diff) < 0.14 && car.nitro > 35 && car.speed > 32,
  };
}
