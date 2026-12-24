import { getCellAt, getMeshHeightAndNormal, getTerrainHeightAt } from './courseGen';
import {
  ActiveDisc,
  Course,
  DiscSpec,
  HandStyle,
  Particle,
  ReleaseAngle,
  Vec3,
  WindState,
} from './types';

export interface StepEvents {
  treeKnock?: Vec3;
  leafHit?: Vec3;
  groundSkip?: Vec3;
  waterSplash?: Vec3;
  basketSink?: { basketId: number; pos: Vec3 };
  cameToRest?: Vec3;
}

const GRAVITY = 9.4;
export const THROW_RELEASE_HEIGHT = 0.78;

function computeTerrainPitchDelta(
  origin: Vec3,
  aimAngle: number,
  launchSpeed: number,
  disc: DiscSpec,
  course?: Course,
): number {
  if (!course) return 0;

  const dirX = Math.cos(aimAngle);
  const dirY = Math.sin(aimAngle);
  const estRange = launchSpeed * (disc.id === 'putter' ? 0.58 : disc.id === 'midrange' ? 0.75 : 0.9);

  // 1. Sample land elevation along the aim ray
  const sampleDists = [
    1.5,
    3.0,
    Math.max(3.5, Math.min(6.0, estRange * 0.65)),
    Math.max(4.5, Math.min(9.5, estRange)),
  ];
  const weights = disc.id === 'putter' ? [0.38, 0.34, 0.18, 0.1] : [0.22, 0.28, 0.28, 0.22];

  let weightedSlope = 0;
  let weightSum = 0;
  for (let i = 0; i < sampleDists.length; i++) {
    const dist = sampleDists[i];
    const sx = origin.x + dirX * dist;
    const sy = origin.y + dirY * dist;
    const gz = getTerrainHeightAt(course, sx, sy);
    if (gz <= 0.05) continue; // ignore water gaps
    const slope = (gz - origin.z) / dist;
    weightedSlope += slope * weights[i];
    weightSum += weights[i];
  }
  let targetSlope = weightSum > 0 ? weightedSlope / weightSum : 0;

  // 2. If aiming directly toward an unsunk basket, blend toward its exact elevation sightline
  let bestBasketSlope: number | null = null;
  let bestBasketScore = Infinity;
  for (const b of course.baskets) {
    if (b.sunk) continue;
    const dx = b.x - origin.x;
    const dy = b.y - origin.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1.1 || dist > Math.max(8, estRange * 1.45)) continue;
    const dot = (dx * dirX + dy * dirY) / dist;
    if (dot > 0.955) {
      // Within ~17 deg of aim line
      const score = (1 - dot) * 20 + dist * 0.15;
      if (score < bestBasketScore) {
        bestBasketScore = score;
        bestBasketSlope = (b.z - origin.z) / dist;
      }
    }
  }

  if (bestBasketSlope !== null) {
    targetSlope = bestBasketSlope * 0.65 + targetSlope * 0.35;
  }

  const clampedSlope = Math.max(-0.42, Math.min(0.55, targetSlope));
  if (clampedSlope >= 0) {
    const uphillGain = disc.id === 'putter' ? 1.08 : disc.id === 'midrange' ? 0.95 : 0.84;
    return launchSpeed * clampedSlope * uphillGain;
  }
  const downhillGain = disc.id === 'putter' ? 0.78 : disc.id === 'midrange' ? 0.66 : 0.54;
  return launchSpeed * clampedSlope * downhillGain;
}

export function createThrownDisc(
  origin: Vec3,
  aimAngle: number,
  power: number,
  disc: DiscSpec,
  hand: HandStyle,
  releaseAngle: ReleaseAngle,
  course?: Course,
): ActiveDisc {
  const clampedPower = Math.max(0.12, Math.min(1, power));
  const isTomahawk = hand === 'tomahawk';
  const baseLaunchSpeed = disc.maxSpeed * (0.28 + 0.72 * clampedPower);
  const handSign = hand === 'backhand' ? 1 : -1;

  // Initial bank: positive bank = curves RIGHT in world space
  // For RHBH: anhyzer curves right (+), hyzer curves left (-)
  let initBank = 0;
  if (!isTomahawk) {
    if (releaseAngle === 'hyzer') initBank = -0.52 * handSign;
    else if (releaseAngle === 'anhyzer') initBank = 0.52 * handSign;
  }

  let launchSpeed = baseLaunchSpeed;
  let vz: number;
  const releaseZ = origin.z + THROW_RELEASE_HEIGHT + (isTomahawk ? 0.34 : 0);

  if (isTomahawk) {
    // High-arcing overhand lob to clear close trees & obstacles, dropping steeply with minimal skip
    const angleHoriz = releaseAngle === 'hyzer' ? 0.9 : releaseAngle === 'anhyzer' ? 1.1 : 1.0;
    const angleLift = releaseAngle === 'hyzer' ? 1.14 : releaseAngle === 'anhyzer' ? 0.88 : 1.0;
    launchSpeed = baseLaunchSpeed * 0.66 * angleHoriz;
    const pitchDelta = computeTerrainPitchDelta(origin, aimAngle, launchSpeed, disc, course);
    vz = Math.max(4.6, (baseLaunchSpeed * 0.58 * angleLift) + Math.max(0, pitchDelta * 0.75));
  } else {
    const baseVz = launchSpeed * disc.launchLift * 0.82 * (0.85 + 0.22 * clampedPower);
    const pitchDelta = computeTerrainPitchDelta(origin, aimAngle, launchSpeed, disc, course);
    vz = Math.max(-launchSpeed * 0.32, baseVz + pitchDelta);
  }

  return {
    pos: { x: origin.x, y: origin.y, z: releaseZ },
    vel: {
      x: Math.cos(aimAngle) * launchSpeed,
      y: Math.sin(aimAngle) * launchSpeed,
      z: vz,
    },
    spin: 0.7 + 0.3 * clampedPower,
    bank: initBank,
    disc,
    hand,
    releaseAngle,
    inFlight: true,
    groundBounces: 0,
    slideTime: 0,
    flightTime: 0,
    trail: [{ x: origin.x, y: origin.y, z: releaseZ }],
    hitWater: false,
    sunkBasketId: null,
  };
}

function applyAerodynamics(
  d: ActiveDisc,
  wind: WindState,
  dt: number,
): void {
  const { disc } = d;
  const isTomahawk = d.hand === 'tomahawk';
  const handSign = d.hand === 'backhand' ? 1 : -1;

  // Air-relative horizontal velocity
  const windSens = isTomahawk ? disc.windSensitivity * 0.55 : disc.windSensitivity;
  const rvx = d.vel.x - wind.vx * windSens;
  const rvy = d.vel.y - wind.vy * windSens;
  const airSpeed = Math.hypot(rvx, rvy);
  const groundSpeed = Math.hypot(d.vel.x, d.vel.y);

  if (airSpeed > 0.15) {
    const fx = rvx / airSpeed;
    const fy = rvy / airSpeed;
    // Right-hand perpendicular in isometric world space (screenX = x - y, screenY = x + y)
    const rx = -fy;
    const ry = fx;

    const speedRatio = Math.min(1.45, airSpeed / disc.maxSpeed);

    if (isTomahawk) {
      // Overhand corkscrew: tight subtle S-barrel roll, minimal glide, drops sharply on target
      const corkscrew = Math.sin(d.flightTime * 3.8) * 1.45;
      d.vel.x += rx * corkscrew * dt;
      d.vel.y += ry * corkscrew * dt;
      d.bank = Math.cos(d.flightTime * 4.5) * 0.9;

      const windPush = 0.42 * windSens;
      d.vel.x += wind.vx * windPush * dt;
      d.vel.y += wind.vy * windPush * dt;

      const liftFromSpeed = Math.min(1.0, speedRatio) * disc.glide * GRAVITY * 0.18;
      d.vel.z += (liftFromSpeed - GRAVITY) * dt;

      const dragFactor = Math.max(0, 1 - disc.drag * 0.55 * dt);
      d.vel.x *= dragFactor;
      d.vel.y *= dragFactor;
      return;
    }

    // High-speed turn (curves RIGHT for RHBH when speedRatio is high)
    const turnStrength = Math.max(0, speedRatio - 0.52) * Math.abs(disc.turn) * 8.4;
    // Low-speed fade (curves LEFT for RHBH as disc slows down)
    const fadeFactor = Math.max(0, 0.78 - speedRatio) / 0.78;
    const fadeStrength = Math.pow(fadeFactor, 1.35) * disc.fade * 8.8;

    // Evolve bank angle naturally: turn banks right, fade banks left
    const targetBank =
      (turnStrength * 0.09 - fadeStrength * 0.12) * handSign +
      (d.releaseAngle === 'hyzer' ? -0.35 : d.releaseAngle === 'anhyzer' ? 0.3 : 0) *
        handSign *
        Math.exp(-d.flightTime * 0.9);
    d.bank += (targetBank - d.bank) * Math.min(1, dt * 3.1);

    // Total lateral aerodynamic acceleration (turn + fade + current bank tilt)
    const lateralAccel = (turnStrength - fadeStrength) * handSign + d.bank * 4.4;

    d.vel.x += rx * lateralAccel * dt;
    d.vel.y += ry * lateralAccel * dt;

    // Direct wind drift + crosswind push on tilted flight plate
    const crossWind = wind.vx * rx + wind.vy * ry;
    const windPush = 0.58 * disc.windSensitivity;
    d.vel.x += wind.vx * windPush * dt;
    d.vel.y += wind.vy * windPush * dt;

    // Headwind/tailwind vertical lift modulation
    const headWind = -(wind.vx * fx + wind.vy * fy); // positive = headwind
    const liftFromSpeed = Math.min(1.15, speedRatio) * disc.glide * GRAVITY * 0.74;
    const windLift = (headWind * 0.42 + Math.abs(crossWind) * Math.abs(d.bank) * 0.25) * disc.windSensitivity;
    d.vel.z += (liftFromSpeed + windLift - GRAVITY) * dt;

    // Air drag (proportional to airSpeed)
    const dragFactor = Math.max(0, 1 - disc.drag * (0.45 + 0.55 * speedRatio) * dt);
    d.vel.x *= dragFactor;
    d.vel.y *= dragFactor;
  } else {
    d.vel.z -= GRAVITY * dt;
    if (groundSpeed > 0.01) {
      d.vel.x *= Math.max(0, 1 - dt * 2.0);
      d.vel.y *= Math.max(0, 1 - dt * 2.0);
    }
  }
}

export function stepDiscPhysics(
  d: ActiveDisc,
  course: Course,
  dt: number,
  particles?: Particle[],
): StepEvents {
  const events: StepEvents = {};
  if (!d.inFlight) return events;

  const subSteps = 3;
  const subDt = dt / subSteps;

  for (let s = 0; s < subSteps; s++) {
    if (!d.inFlight) break;
    d.flightTime += subDt;

    const groundHere = getTerrainHeightAt(course, d.pos.x, d.pos.y);
    const airborne = d.pos.z > groundHere + 0.04;

    if (airborne) {
      applyAerodynamics(d, course.wind, subDt);
    } else {
      d.vel.z -= GRAVITY * subDt;
    }

    d.pos.x += d.vel.x * subDt;
    d.pos.y += d.vel.y * subDt;
    d.pos.z += d.vel.z * subDt;

    // Check basket chain catches (any unsunk basket)
    for (const basket of course.baskets) {
      if (basket.sunk) continue;
      const dx = d.pos.x - basket.x;
      const dy = d.pos.y - basket.y;
      const dist = Math.hypot(dx, dy);
      const catchRadius = 0.44 * d.disc.chainCatchBonus;
      const minZ = basket.z + 0.06;
      const maxZ = basket.z + 1.18;

      if (dist <= catchRadius && d.pos.z >= minZ && d.pos.z <= maxZ) {
        d.inFlight = false;
        d.sunkBasketId = basket.id;
        d.pos.x = basket.x;
        d.pos.y = basket.y;
        d.pos.z = basket.z + 0.48;
        d.vel = { x: 0, y: 0, z: 0 };
        events.basketSink = { basketId: basket.id, pos: { ...d.pos } };
        if (particles) {
          for (let i = 0; i < 18; i++) {
            const ang = (i / 18) * Math.PI * 2 + Math.random() * 0.3;
            const spd = 1.2 + Math.random() * 2.2;
            particles.push({
              x: basket.x,
              y: basket.y,
              z: basket.z + 0.65,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              vz: 1.4 + Math.random() * 2.2,
              life: 0,
              maxLife: 0.65 + Math.random() * 0.35,
              size: 3 + Math.random() * 2.5,
              color: i % 2 === 0 ? basket.color : '#ffe89e',
              kind: 'sparkle',
            });
          }
        }
        return events;
      }
    }

    // Check tree collisions (trunk & canopy)
    for (const tree of course.trees) {
      const dx = d.pos.x - tree.x;
      const dy = d.pos.y - tree.y;
      const dist = Math.hypot(dx, dy);

      // Trunk collision
      if (
        dist < tree.trunkRadius + 0.14 &&
        d.pos.z >= tree.z &&
        d.pos.z <= tree.z + tree.height * 0.55
      ) {
        const nx = dist > 0.001 ? dx / dist : 1;
        const ny = dist > 0.001 ? dy / dist : 0;
        const dot = d.vel.x * nx + d.vel.y * ny;
        if (dot < 0) {
          d.vel.x = (d.vel.x - 1.75 * dot * nx) * 0.52;
          d.vel.y = (d.vel.y - 1.75 * dot * ny) * 0.52;
          d.vel.z *= 0.6;
          d.pos.x = tree.x + nx * (tree.trunkRadius + 0.16);
          d.pos.y = tree.y + ny * (tree.trunkRadius + 0.16);
          events.treeKnock = { ...d.pos };
        }
      } else if (
        // Canopy brush collision
        dist < tree.canopyRadius &&
        d.pos.z >= tree.z + tree.height * 0.36 &&
        d.pos.z <= tree.z + tree.height + 0.25
      ) {
        const damp = Math.pow(0.28, subDt * 6);
        d.vel.x *= damp;
        d.vel.y *= damp;
        d.vel.z -= 1.8 * subDt;
        if (!events.leafHit && Math.hypot(d.vel.x, d.vel.y) > 1.2) {
          events.leafHit = { ...d.pos };
          if (particles) {
            for (let i = 0; i < 6; i++) {
              particles.push({
                x: d.pos.x + (Math.random() - 0.5) * 0.3,
                y: d.pos.y + (Math.random() - 0.5) * 0.3,
                z: d.pos.z,
                vx: (Math.random() - 0.5) * 1.4 + course.wind.vx * 0.4,
                vy: (Math.random() - 0.5) * 1.4 + course.wind.vy * 0.4,
                vz: 0.4 + Math.random() * 0.8,
                life: 0,
                maxLife: 0.8 + Math.random() * 0.5,
                size: 3.2,
                color: tree.kind === 'birch' ? '#8dd38a' : '#4a8f63',
                kind: 'leaf',
              });
            }
          }
        }
      }
    }

    // Check rock collisions
    for (const rock of course.rocks) {
      const dx = d.pos.x - rock.x;
      const dy = d.pos.y - rock.y;
      const dist = Math.hypot(dx, dy);
      if (dist < rock.radius + 0.14 && d.pos.z <= rock.z + rock.height + 0.1) {
        const nx = dist > 0.001 ? dx / dist : 1;
        const ny = dist > 0.001 ? dy / dist : 0;
        const dot = d.vel.x * nx + d.vel.y * ny;
        if (dot < 0) {
          d.vel.x = (d.vel.x - 1.65 * dot * nx) * 0.58;
          d.vel.y = (d.vel.y - 1.65 * dot * ny) * 0.58;
          d.vel.z = Math.max(0.6, Math.abs(d.vel.z) * 0.45);
          d.pos.x = rock.x + nx * (rock.radius + 0.15);
          d.pos.y = rock.y + ny * (rock.radius + 0.15);
          events.treeKnock = { ...d.pos };
        }
      }
    }

    // Sloped low-poly mesh terrain collision
    const cell = getCellAt(course, d.pos.x, d.pos.y);
    const surf = getMeshHeightAndNormal(course, d.pos.x, d.pos.y);
    const groundZ = surf.z;

    if (d.pos.z <= groundZ) {
      // Only open water (not dry sand or sloped sandy beach facets) counts as a water hazard
      if (cell.type === 'water' && groundZ <= 0.015) {
        d.pos.z = 0;
        d.inFlight = false;
        d.hitWater = true;
        d.vel = { x: 0, y: 0, z: 0 };
        events.waterSplash = { ...d.pos };
        if (particles) {
          for (let i = 0; i < 16; i++) {
            const ang = (i / 16) * Math.PI * 2 + Math.random() * 0.25;
            const spd = 0.8 + Math.random() * 1.9;
            particles.push({
              x: d.pos.x,
              y: d.pos.y,
              z: 0.05,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              vz: 1.5 + Math.random() * 2.2,
              life: 0,
              maxLife: 0.55 + Math.random() * 0.3,
              size: 2.8 + Math.random() * 2,
              color: '#9ee6ff',
              kind: 'splash',
            });
          }
        }
        return events;
      }

      // Land bounce / skip / slide along exact mesh slope normal
      d.pos.z = groundZ;
      const horizSpeed = Math.hypot(d.vel.x, d.vel.y);
      const surfaceFriction =
        cell.type === 'sand' ? 0.34 : cell.type === 'rough' ? 0.55 : d.disc.groundFriction;
      const vn = d.vel.x * surf.nx + d.vel.y * surf.ny + d.vel.z * surf.nz;

      if (d.groundBounces === 0 && horizSpeed > 4.0 && cell.type !== 'sand' && d.hand !== 'tomahawk') {
        // Satisfying angled disc skip off the sloped facet!
        const bounce = Math.min(2.3, Math.abs(vn) * 0.42 + horizSpeed * 0.08);
        d.vel.x = (d.vel.x - vn * surf.nx) * surfaceFriction * 0.92 + surf.nx * bounce;
        d.vel.y = (d.vel.y - vn * surf.ny) * surfaceFriction * 0.92 + surf.ny * bounce;
        d.vel.z = Math.max(0.45, surf.nz * bounce);
        d.groundBounces += 1;
        events.groundSkip = { ...d.pos };
      } else {
        // Tomahawk drops steeply with minimal skip
        if (d.hand === 'tomahawk' && d.groundBounces === 0) {
          d.vel.x *= 0.42;
          d.vel.y *= 0.42;
          d.vel.z = 0;
          d.groundBounces += 1;
          events.groundSkip = { ...d.pos };
        }
        // Project velocity onto slope plane and apply realistic grass friction so disc stops on hills
        d.slideTime += subDt;
        if (vn < 0) {
          d.vel.x -= vn * surf.nx;
          d.vel.y -= vn * surf.ny;
          d.vel.z -= vn * surf.nz;
        }
        // Only apply gentle downhill slide on steeper slopes, fading out as grass catches the disc
        const slopeMag = Math.hypot(surf.nx, surf.ny);
        if (slopeMag > 0.24 && d.slideTime < 0.75) {
          const pullFade = Math.max(0, 1 - d.slideTime / 0.75);
          d.vel.x += surf.nx * GRAVITY * 0.24 * pullFade * subDt;
          d.vel.y += surf.ny * GRAVITY * 0.24 * pullFade * subDt;
        }

        // Progressive viscous + linear grass braking so discs settle cleanly on any angled slope
        const extraBrake = 1 + d.slideTime * 2.4;
        const slideDamp = Math.pow(surfaceFriction * 0.42, subDt * 6.8 * extraBrake);
        d.vel.x *= slideDamp;
        d.vel.y *= slideDamp;

        const curSpeed = Math.hypot(d.vel.x, d.vel.y);
        const linearDecel = (cell.type === 'sand' ? 3.2 : 1.75) * subDt;
        if (curSpeed <= linearDecel) {
          d.vel.x = 0;
          d.vel.y = 0;
        } else {
          const scale = (curSpeed - linearDecel) / curSpeed;
          d.vel.x *= scale;
          d.vel.y *= scale;
        }
        d.vel.z = Math.min(0, d.vel.z);
        d.groundBounces += 1;
      }

      if ((Math.hypot(d.vel.x, d.vel.y) < 0.32 && d.vel.z <= 0.05) || d.slideTime > 1.35) {
        d.vel = { x: 0, y: 0, z: 0 };
        d.inFlight = false;
        events.cameToRest = { ...d.pos };
        return events;
      }
    }

    // Safety cap on flight duration
    if (d.flightTime > 8.5) {
      d.inFlight = false;
      events.cameToRest = { ...d.pos };
      return events;
    }
  }

  // Record trail point
  const last = d.trail[d.trail.length - 1];
  if (!last || Math.hypot(d.pos.x - last.x, d.pos.y - last.y, d.pos.z - last.z) > 0.14) {
    d.trail.push({ ...d.pos });
    if (d.trail.length > 90) d.trail.shift();
  }

  return events;
}

/**
 * Predicts the disc's natural flight arc (without wind, so reading the wind stays a fun skill!).
 */
export function predictFlightArc(
  origin: Vec3,
  aimAngle: number,
  power: number,
  disc: DiscSpec,
  hand: HandStyle,
  releaseAngle: ReleaseAngle,
  course: Course,
): Vec3[] {
  const ghost = createThrownDisc(origin, aimAngle, power, disc, hand, releaseAngle, course);
  const zeroWind: WindState = { vx: 0, vy: 0, mph: 0, angle: 0 };
  const points: Vec3[] = [{ ...ghost.pos }];
  const dt = 0.035;

  for (let i = 0; i < 48; i++) {
    ghost.flightTime += dt;
    applyAerodynamics(ghost, zeroWind, dt);
    ghost.pos.x += ghost.vel.x * dt;
    ghost.pos.y += ghost.vel.y * dt;
    ghost.pos.z += ghost.vel.z * dt;

    const gz = getTerrainHeightAt(course, ghost.pos.x, ghost.pos.y);
    if (ghost.pos.z <= gz) {
      points.push({ x: ghost.pos.x, y: ghost.pos.y, z: gz + 0.04 });
      break;
    }
    if (i % 2 === 0) {
      points.push({ ...ghost.pos });
    }
  }
  return points;
}
