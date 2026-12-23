import { PRNG, getTodayKey } from './rng';
import { Basket, Course, RockProp, TerrainCell, TileType, TreeProp, Vec3, WindState } from './types';

export const ELEVATION_STEP = 0.55;

const BASKET_PALETTE = [
  { name: 'Coral', color: '#ff6b6b', emoji: '🔴' },
  { name: 'Amber', color: '#f5b74c', emoji: '🟡' },
  { name: 'Mint', color: '#4cd3a5', emoji: '🟢' },
  { name: 'Sky', color: '#56b4f5', emoji: '🔵' },
  { name: 'Lavender', color: '#b68cff', emoji: '🟣' },
] as const;

function smoothNoise2D(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;

  const hash = (ix: number, iy: number): number => {
    let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };

  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);

  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number, seed: number): number {
  return (
    smoothNoise2D(x * 0.14, y * 0.14, seed) * 0.6 +
    smoothNoise2D(x * 0.3, y * 0.3, seed + 97) * 0.3 +
    smoothNoise2D(x * 0.6, y * 0.6, seed + 211) * 0.1
  );
}

export function getTerrainHeightAt(course: Course, wx: number, wy: number): number {
  const gx = Math.floor(wx);
  const gy = Math.floor(wy);
  if (gx < 0 || gy < 0 || gx >= course.width || gy >= course.height) {
    return 0;
  }
  return course.cells[gy][gx].elevation * ELEVATION_STEP;
}

export function getCellAt(course: Course, wx: number, wy: number): TerrainCell {
  const gx = Math.floor(wx);
  const gy = Math.floor(wy);
  if (gx < 0 || gy < 0 || gx >= course.width || gy >= course.height) {
    return { type: 'water', elevation: 0 };
  }
  return course.cells[gy][gx];
}

export function generateCourse(mode: 'daily' | 'practice', customSeed?: number): Course {
  const today = getTodayKey();
  const seed = mode === 'daily' ? today.seed : (customSeed ?? ((Date.now() & 0xffffffff) >>> 0));
  const rng = new PRNG(seed);

  const width = 26;
  const height = 26;
  const cx = width / 2;
  const cy = height / 2;

  // Pick 2-3 lobe centers to give each island a distinct cozy Coffee-Golf silhouette
  const lobes = [
    { x: cx + rng.range(-2.2, 2.2), y: cy + rng.range(-2.2, 2.2), r: rng.range(7.2, 8.6) },
    { x: cx + rng.range(-5.0, 5.0), y: cy + rng.range(-5.0, 5.0), r: rng.range(5.2, 6.8) },
    { x: cx + rng.range(-5.0, 5.0), y: cy + rng.range(-5.0, 5.0), r: rng.range(4.8, 6.4) },
  ];

  // Optional small interior pond or cove
  const hasPond = rng.next() < 0.65;
  const pondX = cx + rng.range(-3.2, 3.2);
  const pondY = cy + rng.range(-3.2, 3.2);
  const pondR = rng.range(1.7, 2.4);

  const cells: TerrainCell[][] = [];
  for (let y = 0; y < height; y++) {
    const row: TerrainCell[] = [];
    for (let x = 0; x < width; x++) {
      let influence = 0;
      for (const l of lobes) {
        const d = Math.hypot(x + 0.5 - l.x, y + 0.5 - l.y);
        const val = Math.max(0, 1 - d / l.r);
        influence = Math.max(influence, val);
      }

      const n = fbm(x, y, seed);
      let hVal = influence * 0.85 + (n - 0.35) * 0.52;

      // Carve small scenic pond
      if (hasPond) {
        const pd = Math.hypot(x + 0.5 - pondX, y + 0.5 - pondY);
        if (pd < pondR) {
          hVal -= (1 - pd / pondR) * 0.85;
        }
      }

      // Keep outer 2-tile border water for clean floating island look
      const edgeDist = Math.min(x, y, width - 1 - x, height - 1 - y);
      if (edgeDist < 2) {
        hVal = -1;
      } else if (edgeDist === 2) {
        hVal -= 0.25;
      }

      let elevation = 0;
      let type: TileType = 'water';
      if (hVal > 0.17) {
        if (hVal < 0.35) elevation = 1;
        else if (hVal < 0.56) elevation = 2;
        else if (hVal < 0.76) elevation = 3;
        else elevation = 4;

        type = n > 0.56 ? 'rough' : 'fairway';
      }

      row.push({ type, elevation });
    }
    cells.push(row);
  }

  // Smooth out isolated single water or land pixels for cleaner terraces
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      let landNeighbors = 0;
      const dirs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      for (const [dx, dy] of dirs) {
        if (cells[y + dy][x + dx].elevation > 0) landNeighbors++;
      }
      if (cells[y][x].elevation === 0 && landNeighbors === 4) {
        cells[y][x] = { type: 'fairway', elevation: 1 };
      } else if (cells[y][x].elevation > 0 && landNeighbors === 0) {
        cells[y][x] = { type: 'water', elevation: 0 };
      }
    }
  }

  // Add cozy sand beaches on some elevation-1 shore tiles
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      if (cells[y][x].elevation === 1) {
        const nearWater =
          cells[y - 1][x].elevation === 0 ||
          cells[y + 1][x].elevation === 0 ||
          cells[y][x - 1].elevation === 0 ||
          cells[y][x + 1].elevation === 0;
        if (nearWater && smoothNoise2D(x * 0.45, y * 0.45, seed + 503) > 0.58) {
          cells[y][x].type = 'sand';
        }
      }
    }
  }

  // Collect valid land tiles (non-water, at least 1 land neighbor on all 4 sides preferred)
  const solidTiles: Array<{ x: number; y: number; elevation: number }> = [];
  const fallbackTiles: Array<{ x: number; y: number; elevation: number }> = [];
  for (let y = 3; y < height - 3; y++) {
    for (let x = 3; x < width - 3; x++) {
      const c = cells[y][x];
      if (c.elevation <= 0) continue;
      const allLand =
        cells[y - 1][x].elevation > 0 &&
        cells[y + 1][x].elevation > 0 &&
        cells[y][x - 1].elevation > 0 &&
        cells[y][x + 1].elevation > 0;
      if (allLand) solidTiles.push({ x, y, elevation: c.elevation });
      else fallbackTiles.push({ x, y, elevation: c.elevation });
    }
  }

  const candidateTiles = solidTiles.length >= 12 ? solidTiles : [...solidTiles, ...fallbackTiles];

  // Pick tee near the south-west / lower-front edge of the island for great opening view
  candidateTiles.sort((a, b) => a.x + a.y - (b.x + b.y));
  const teeCandidates = candidateTiles.slice(Math.floor(candidateTiles.length * 0.65));
  const teeTile = rng.pick(teeCandidates.length > 0 ? teeCandidates : candidateTiles);
  cells[teeTile.y][teeTile.x].type = 'tee';
  const tee: Vec3 = {
    x: teeTile.x + 0.5,
    y: teeTile.y + 0.5,
    z: cells[teeTile.y][teeTile.x].elevation * ELEVATION_STEP,
  };

  // Pick 5 well-spaced baskets across the island
  const chosenSpots: Array<{ x: number; y: number }> = [];
  const minDistFromTee = 4.6;
  let minSpacing = 5.4;

  for (let i = 0; i < 5; i++) {
    let bestSpot: { x: number; y: number } | null = null;
    for (let attempt = 0; attempt < 180; attempt++) {
      const t = rng.pick(candidateTiles);
      const px = t.x + 0.5;
      const py = t.y + 0.5;
      if (Math.hypot(px - tee.x, py - tee.y) < minDistFromTee) continue;
      const tooClose = chosenSpots.some((s) => Math.hypot(px - s.x, py - s.y) < minSpacing);
      if (tooClose) continue;
      bestSpot = { x: px, y: py };
      break;
    }
    if (!bestSpot) {
      // Relax spacing and pick farthest available tile
      minSpacing = Math.max(3.2, minSpacing - 0.8);
      let maxMinD = -1;
      for (const t of candidateTiles) {
        const px = t.x + 0.5;
        const py = t.y + 0.5;
        let minD = Math.hypot(px - tee.x, py - tee.y);
        for (const s of chosenSpots) {
          minD = Math.min(minD, Math.hypot(px - s.x, py - s.y));
        }
        if (minD > maxMinD) {
          maxMinD = minD;
          bestSpot = { x: px, y: py };
        }
      }
    }
    if (bestSpot) {
      chosenSpots.push(bestSpot);
    }
  }

  const baskets: Basket[] = chosenSpots.map((spot, idx) => {
    const gx = Math.floor(spot.x);
    const gy = Math.floor(spot.y);
    cells[gy][gx].type = 'green';
    // Make immediate orthogonal neighbors fairway if they are rough, for a tidy green apron
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = gx + dx;
      const ny = gy + dy;
      if (nx >= 0 && ny >= 0 && nx < width && ny < height && cells[ny][nx].elevation > 0) {
        if (cells[ny][nx].type === 'rough') cells[ny][nx].type = 'fairway';
      }
    }
    const palette = BASKET_PALETTE[idx % BASKET_PALETTE.length];
    return {
      id: idx,
      name: palette.name,
      color: palette.color,
      emoji: palette.emoji,
      x: spot.x,
      y: spot.y,
      z: cells[gy][gx].elevation * ELEVATION_STEP,
      sunk: false,
      strokesToSink: 0,
      sinkOrder: 0,
      chainSwing: 0,
      chainSwingVel: 0,
    };
  });

  // Paint gentle fairway corridors from tee to a couple baskets so island reads like a course
  const paintCorridor = (x0: number, y0: number, x1: number, y1: number) => {
    const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const gx = Math.floor(x0 + (x1 - x0) * t);
      const gy = Math.floor(y0 + (y1 - y0) * t);
      if (gx >= 0 && gy >= 0 && gx < width && gy < height) {
        if (cells[gy][gx].elevation > 0 && cells[gy][gx].type === 'rough') {
          cells[gy][gx].type = 'fairway';
        }
      }
    }
  };
  for (const b of baskets) {
    paintCorridor(tee.x, tee.y, b.x, b.y);
  }

  // Place cozy trees (pines, birches, bushes) on rough & outer fairway edges
  const trees: TreeProp[] = [];
  const isClearOfKeyPoints = (wx: number, wy: number, pad: number): boolean => {
    if (Math.hypot(wx - tee.x, wy - tee.y) < pad + 0.5) return false;
    for (const b of baskets) {
      if (Math.hypot(wx - b.x, wy - b.y) < pad) return false;
    }
    return true;
  };

  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const cell = cells[y][x];
      if (cell.elevation <= 0 || cell.type === 'sand' || cell.type === 'green' || cell.type === 'tee') continue;
      const prob = cell.type === 'rough' ? 0.34 : 0.065;
      if (rng.next() > prob) continue;

      const wx = x + rng.range(0.22, 0.78);
      const wy = y + rng.range(0.22, 0.78);
      if (!isClearOfKeyPoints(wx, wy, 1.85)) continue;
      if (trees.some((tr) => Math.hypot(tr.x - wx, tr.y - wy) < 0.95)) continue;

      const roll = rng.next();
      const kind: TreeProp['kind'] = roll < 0.58 ? 'pine' : roll < 0.85 ? 'birch' : 'bush';
      trees.push({
        x: wx,
        y: wy,
        z: cell.elevation * ELEVATION_STEP,
        kind,
        height: kind === 'pine' ? rng.range(1.65, 2.35) : kind === 'birch' ? rng.range(1.4, 1.95) : rng.range(0.55, 0.8),
        canopyRadius: kind === 'pine' ? rng.range(0.48, 0.68) : kind === 'birch' ? rng.range(0.52, 0.72) : rng.range(0.36, 0.48),
        trunkRadius: kind === 'bush' ? 0.08 : 0.14,
        swayPhase: rng.range(0, Math.PI * 2),
        tint: rng.range(-1, 1),
      });
    }
  }

  // Place a few decorative boulders
  const rocks: RockProp[] = [];
  for (let i = 0; i < 14; i++) {
    const t = rng.pick(candidateTiles);
    const wx = t.x + rng.range(0.25, 0.75);
    const wy = t.y + rng.range(0.25, 0.75);
    if (!isClearOfKeyPoints(wx, wy, 1.6)) continue;
    if (trees.some((tr) => Math.hypot(tr.x - wx, tr.y - wy) < 0.85)) continue;
    if (rocks.some((rk) => Math.hypot(rk.x - wx, rk.y - wy) < 1.1)) continue;
    rocks.push({
      x: wx,
      y: wy,
      z: cells[t.y][t.x].elevation * ELEVATION_STEP,
      radius: rng.range(0.22, 0.36),
      height: rng.range(0.2, 0.34),
    });
  }

  // Seed wind: 3 to 13 mph
  const mph = Math.round(rng.range(3, 13));
  const angle = rng.range(0, Math.PI * 2);
  // World wind speed scaled to disc aerodynamics
  const worldSpeed = mph * 0.24;
  const wind: WindState = {
    vx: Math.cos(angle) * worldSpeed,
    vy: Math.sin(angle) * worldSpeed,
    mph,
    angle,
  };

  return {
    id: mode === 'daily' ? `daily-${today.key}` : `practice-${seed}`,
    mode,
    dateLabel: mode === 'daily' ? today.label : `#${seed % 10000}`,
    seed,
    width,
    height,
    cells,
    tee,
    baskets,
    trees,
    rocks,
    wind,
    par: 10,
  };
}
