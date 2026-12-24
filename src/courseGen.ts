import { PRNG, getTodayKey } from './rng';
import { Basket, Course, RockProp, TerrainCell, TileType, TreeProp, Vec3, WindState } from './types';
import { LevelDef, ZONES } from './levels';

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

export function buildVertexHeights(cells: TerrainCell[][], width: number, height: number): number[][] {
  const vz: number[][] = Array.from({ length: height + 1 }, () => new Array<number>(width + 1).fill(0));
  for (let vy = 0; vy <= height; vy++) {
    for (let vx = 0; vx <= width; vx++) {
      let sum = 0;
      let landCount = 0;
      let total = 0;
      for (let dy = -1; dy <= 0; dy++) {
        for (let dx = -1; dx <= 0; dx++) {
          const cx = vx + dx;
          const cy = vy + dy;
          if (cx >= 0 && cy >= 0 && cx < width && cy < height) {
            const e = cells[cy][cx].elevation;
            sum += e * ELEVATION_STEP;
            if (e > 0) landCount++;
            total++;
          }
        }
      }
      vz[vy][vx] = landCount === 0 ? 0 : landCount < total ? (sum / total) * 0.42 : sum / total;
    }
  }
  return vz;
}

function sampleMeshSurface(
  vz: number[][],
  width: number,
  height: number,
  wx: number,
  wy: number,
): { z: number; nx: number; ny: number; nz: number } {
  const gx = Math.floor(wx);
  const gy = Math.floor(wy);
  if (gx < 0 || gy < 0 || gx >= width || gy >= height) {
    return { z: 0, nx: 0, ny: 0, nz: 1 };
  }
  const fx = wx - gx;
  const fy = wy - gy;

  const z00 = vz[gy][gx];
  const z10 = vz[gy][gx + 1];
  const z11 = vz[gy + 1][gx + 1];
  const z01 = vz[gy + 1][gx];

  let ax: number, ay: number, az: number;
  let bx: number, by: number, bz: number;
  let cx: number, cy: number, cz: number;

  if ((gx + gy) % 2 === 0) {
    // Diagonal (0,0) -> (1,1)
    if (fx >= fy) {
      ax = 0; ay = 0; az = z00;
      bx = 1; by = 0; bz = z10;
      cx = 1; cy = 1; cz = z11;
    } else {
      ax = 0; ay = 0; az = z00;
      bx = 1; by = 1; bz = z11;
      cx = 0; cy = 1; cz = z01;
    }
  } else {
    // Diagonal (1,0) -> (0,1)
    if (fx + fy <= 1) {
      ax = 0; ay = 0; az = z00;
      bx = 1; by = 0; bz = z10;
      cx = 0; cy = 1; cz = z01;
    } else {
      ax = 1; ay = 0; az = z10;
      bx = 1; by = 1; bz = z11;
      cx = 0; cy = 1; cz = z01;
    }
  }

  // Barycentric coordinates in XY for point (fx, fy)
  const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
  const wA = ((by - cy) * (fx - cx) + (cx - bx) * (fy - cy)) / det;
  const wB = ((cy - ay) * (fx - cx) + (ax - cx) * (fy - cy)) / det;
  const wC = 1 - wA - wB;
  const z = wA * az + wB * bz + wC * cz;

  // Unit triangle normal pointing upward (+z)
  const ux = bx - ax;
  const uy = by - ay;
  const uz = bz - az;
  const vx2 = cx - ax;
  const vy2 = cy - ay;
  const vz2 = cz - az;
  let nx = uy * vz2 - uz * vy2;
  let ny = uz * vx2 - ux * vz2;
  let nz = ux * vy2 - uy * vx2;
  if (nz < 0) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }
  const len = Math.hypot(nx, ny, nz) || 1;
  return { z, nx: nx / len, ny: ny / len, nz: nz / len };
}

export function getMeshHeightAndNormal(
  course: Course,
  wx: number,
  wy: number,
): { z: number; nx: number; ny: number; nz: number } {
  return sampleMeshSurface(course.vertexHeights, course.width, course.height, wx, wy);
}

export function getTerrainHeightAt(course: Course, wx: number, wy: number): number {
  return sampleMeshSurface(course.vertexHeights, course.width, course.height, wx, wy).z;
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

  const width = 34;
  const height = 34;
  const cx = width / 2;
  const cy = height / 2;

  // Pick a distinct spread-out island archetype
  const archetypeList = ['Archipelago', 'Crescent Atoll', 'Highland Ridge', 'Twin Islands'] as const;
  const archetype = rng.pick(archetypeList);

  const lobes: Array<{ x: number; y: number; r: number; boost?: number }> = [];
  let lagoon: { x: number; y: number; r: number; depth: number } | null = null;

  if (archetype === 'Archipelago') {
    // 5 spread-out islands across the 34x34 sea with over-water carries
    const baseAng = rng.range(0, Math.PI * 2);
    lobes.push({ x: cx + rng.range(-1.8, 1.8), y: cy + rng.range(-1.8, 1.8), r: rng.range(4.8, 5.8) });
    for (let i = 0; i < 4; i++) {
      const a = baseAng + (i / 4) * Math.PI * 2 + rng.range(-0.28, 0.28);
      const dist = rng.range(8.5, 11.2);
      lobes.push({
        x: cx + Math.cos(a) * dist,
        y: cy + Math.sin(a) * dist,
        r: rng.range(4.8, 6.2),
      });
    }
  } else if (archetype === 'Crescent Atoll') {
    // Wide horseshoe ring of land surrounding a scenic central lagoon
    const gapAngle = rng.range(0, Math.PI * 2);
    const numLobes = 6;
    for (let i = 0; i < numLobes; i++) {
      const t = i / (numLobes - 1);
      const a = gapAngle + 0.55 + t * (Math.PI * 2 - 1.1);
      const dist = rng.range(8.2, 10.4);
      lobes.push({
        x: cx + Math.cos(a) * dist,
        y: cy + Math.sin(a) * dist,
        r: rng.range(5.4, 6.8),
      });
    }
    lagoon = { x: cx + rng.range(-1.4, 1.4), y: cy + rng.range(-1.4, 1.4), r: rng.range(5.6, 6.8), depth: 1.05 };
  } else if (archetype === 'Highland Ridge') {
    // Sweeping elongated S-shaped ridge stretching corner-to-corner
    const axisAng = rng.range(0, Math.PI);
    const perpX = -Math.sin(axisAng);
    const perpY = Math.cos(axisAng);
    const dirX = Math.cos(axisAng);
    const dirY = Math.sin(axisAng);
    const offsets = [-10.5, -5.2, 0, 5.2, 10.5];
    for (let i = 0; i < offsets.length; i++) {
      const along = offsets[i];
      const bend = Math.sin((i / (offsets.length - 1)) * Math.PI * 2) * 3.6;
      lobes.push({
        x: cx + dirX * along + perpX * bend + rng.range(-1.0, 1.0),
        y: cy + dirY * along + perpY * bend + rng.range(-1.0, 1.0),
        r: rng.range(5.4, 6.8),
        boost: i === 2 ? 0.14 : 0,
      });
    }
  } else {
    // Twin Islands: two broad landmasses separated by a scenic strait + sandbar stepping stone
    const axisAng = rng.range(0, Math.PI);
    const dx = Math.cos(axisAng);
    const dy = Math.sin(axisAng);
    const px = -dy;
    const py = dx;
    lobes.push({ x: cx - dx * 8.0 + px * 1.4, y: cy - dy * 8.0 + py * 1.4, r: rng.range(6.8, 7.8) });
    lobes.push({ x: cx - dx * 6.2 - px * 3.2, y: cy - dy * 6.2 - py * 3.2, r: rng.range(5.2, 6.2) });
    lobes.push({ x: cx + dx * 8.0 - px * 1.4, y: cy + dy * 8.0 - py * 1.4, r: rng.range(6.8, 7.8) });
    lobes.push({ x: cx + dx * 6.2 + px * 3.2, y: cy + dy * 6.2 + py * 3.2, r: rng.range(5.2, 6.2) });
    // Small central stepping-stone sandbar
    lobes.push({ x: cx + rng.range(-1.2, 1.2), y: cy + rng.range(-1.2, 1.2), r: rng.range(3.2, 3.9) });
  }

  const cells: TerrainCell[][] = [];
  for (let y = 0; y < height; y++) {
    const row: TerrainCell[] = [];
    for (let x = 0; x < width; x++) {
      let influence = 0;
      for (const l of lobes) {
        const d = Math.hypot(x + 0.5 - l.x, y + 0.5 - l.y);
        const val = Math.max(0, 1 - d / l.r) + (l.boost ?? 0) * Math.max(0, 1 - d / l.r);
        influence = Math.max(influence, val);
      }

      const n = fbm(x, y, seed);
      let hVal = influence * 0.88 + (n - 0.35) * 0.48;

      // Carve scenic lagoon for Crescent Atoll
      if (lagoon) {
        const pd = Math.hypot(x + 0.5 - lagoon.x, y + 0.5 - lagoon.y);
        if (pd < lagoon.r) {
          hVal -= (1 - pd / lagoon.r) * lagoon.depth;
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

  // Build smooth triangulated vertex heightfield matching the Low-Poly Angled Mesh renderer
  const vertexHeights = buildVertexHeights(cells, width, height);

  // Pick tee near the south-west / lower-front edge of the island for great opening view
  candidateTiles.sort((a, b) => a.x + a.y - (b.x + b.y));
  const teeCandidates = candidateTiles.slice(Math.floor(candidateTiles.length * 0.65));
  const teeTile = rng.pick(teeCandidates.length > 0 ? teeCandidates : candidateTiles);
  cells[teeTile.y][teeTile.x].type = 'tee';
  const teeX = teeTile.x + 0.5;
  const teeY = teeTile.y + 0.5;
  const tee: Vec3 = {
    x: teeX,
    y: teeY,
    z: sampleMeshSurface(vertexHeights, width, height, teeX, teeY).z,
  };

  // Pick 5 widely spread-out baskets across the expanded course
  const chosenSpots: Array<{ x: number; y: number }> = [];
  const minDistFromTee = 7.4;
  let minSpacing = 9.0;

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
      z: sampleMeshSurface(vertexHeights, width, height, spot.x, spot.y).z,
      sunk: false,
      strokesToSink: 0,
      sinkOrder: 0,
      chainSwing: 0,
      chainSwingVel: 0,
      vanishProgress: 0,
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
        z: sampleMeshSurface(vertexHeights, width, height, wx, wy).z,
        kind,
        height: kind === 'pine' ? rng.range(1.65, 2.35) : kind === 'birch' ? rng.range(1.4, 1.95) : rng.range(0.55, 0.8),
        canopyRadius: kind === 'pine' ? rng.range(0.48, 0.68) : kind === 'birch' ? rng.range(0.52, 0.72) : rng.range(0.36, 0.48),
        trunkRadius: kind === 'bush' ? 0.08 : 0.14,
        swayPhase: rng.range(0, Math.PI * 2),
        tint: rng.range(-1, 1),
      });
    }
  }

  // Place decorative boulders across the larger island
  const rocks: RockProp[] = [];
  for (let i = 0; i < 20; i++) {
    const t = rng.pick(candidateTiles);
    const wx = t.x + rng.range(0.25, 0.75);
    const wy = t.y + rng.range(0.25, 0.75);
    if (!isClearOfKeyPoints(wx, wy, 1.6)) continue;
    if (trees.some((tr) => Math.hypot(tr.x - wx, tr.y - wy) < 0.85)) continue;
    if (rocks.some((rk) => Math.hypot(rk.x - wx, rk.y - wy) < 1.1)) continue;
    rocks.push({
      x: wx,
      y: wy,
      z: sampleMeshSurface(vertexHeights, width, height, wx, wy).z,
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
    archetype,
    dateLabel: mode === 'daily' ? today.label : `#${seed % 10000}`,
    seed,
    width,
    height,
    cells,
    vertexHeights,
    tee,
    baskets,
    trees,
    rocks,
    wind,
    par: 10,
  };
}

export function generateLevelCourse(level: LevelDef): Course {
  const seed = level.seed;
  const rng = new PRNG(seed);
  const width = level.gridSize;
  const height = level.gridSize;
  const cx = width / 2;
  const cy = height / 2;

  const cells: TerrainCell[][] = [];
  const ponds: Array<{ x: number; y: number; r: number; depth: number }> = [];
  const lobes: Array<{ x: number; y: number; r: number; boost?: number }> = [];

  const mountainSpireList: Array<{ x: number; y: number; r: number; h: number }> = [];
  let mountainGorge: { dx: number; dy: number; offset: number; halfW: number } | null = null;

  if (level.layout.startsWith('park-')) {
    const parkR = width * 0.44;
    lobes.push({ x: cx, y: cy, r: parkR });
    if (level.layout === 'park-pond') {
      const a = rng.range(0, Math.PI * 2);
      ponds.push({ x: cx + Math.cos(a) * 3.5, y: cy + Math.sin(a) * 3.5, r: 4.1, depth: 1.4 });
    } else if (level.layout === 'park-twin-pond') {
      const a = rng.range(0, Math.PI);
      ponds.push({ x: cx + Math.cos(a) * 5.2, y: cy + Math.sin(a) * 5.2, r: 3.8, depth: 1.4 });
      ponds.push({ x: cx - Math.cos(a) * 5.2, y: cy - Math.sin(a) * 5.2, r: 3.6, depth: 1.4 });
    }
  } else if (level.layout === 'archipelago') {
    const baseAng = rng.range(0, Math.PI * 2);
    lobes.push({ x: cx + rng.range(-1.5, 1.5), y: cy + rng.range(-1.5, 1.5), r: rng.range(5.0, 5.8) });
    for (let i = 0; i < 4; i++) {
      const a = baseAng + (i / 4) * Math.PI * 2 + rng.range(-0.25, 0.25);
      const dist = width * rng.range(0.25, 0.32);
      lobes.push({ x: cx + Math.cos(a) * dist, y: cy + Math.sin(a) * dist, r: rng.range(5.0, 6.4) });
    }
  } else if (level.layout === 'atoll') {
    const gapAngle = rng.range(0, Math.PI * 2);
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      const a = gapAngle + 0.5 + t * (Math.PI * 2 - 1.0);
      const dist = width * rng.range(0.25, 0.3);
      lobes.push({ x: cx + Math.cos(a) * dist, y: cy + Math.sin(a) * dist, r: rng.range(5.6, 7.0) });
    }
    ponds.push({ x: cx, y: cy, r: width * 0.19, depth: 1.25 });
  } else if (level.layout === 'twin') {
    const axisAng = rng.range(0, Math.PI);
    const dx = Math.cos(axisAng);
    const dy = Math.sin(axisAng);
    const px = -dy;
    const py = dx;
    const sep = width * 0.23;
    lobes.push({ x: cx - dx * sep + px * 1.4, y: cy - dy * sep + py * 1.4, r: 7.2 });
    lobes.push({ x: cx - dx * (sep * 0.78) - px * 3.0, y: cy - dy * (sep * 0.78) - py * 3.0, r: 5.8 });
    lobes.push({ x: cx + dx * sep - px * 1.4, y: cy + dy * sep - py * 1.4, r: 7.2 });
    lobes.push({ x: cx + dx * (sep * 0.78) + px * 3.0, y: cy + dy * (sep * 0.78) + py * 3.0, r: 5.8 });
    lobes.push({ x: cx, y: cy, r: 3.6 });
  } else if (level.layout === 'mountain-ridge' || level.layout === 'mountain-peaks') {
    // Dramatic jagged alpine massif with towering steep spires & a carved gorge pass
    lobes.push({ x: cx, y: cy, r: width * 0.44 });
    const spireCount = level.layout === 'mountain-peaks' ? 5 : 4;
    const baseAng = rng.range(0, Math.PI * 2);
    for (let i = 0; i < spireCount; i++) {
      const a = baseAng + (i / spireCount) * Math.PI * 2 + rng.range(-0.28, 0.28);
      const dist = i === 0 && level.layout === 'mountain-peaks' ? rng.range(1.5, 3.2) : width * rng.range(0.18, 0.28);
      mountainSpireList.push({
        x: cx + Math.cos(a) * dist,
        y: cy + Math.sin(a) * dist,
        r: width * rng.range(0.17, 0.24),
        h: rng.range(1.15, 1.55),
      });
    }
    const gorgeAng = baseAng + Math.PI * 0.5 + rng.range(-0.35, 0.35);
    mountainGorge = {
      dx: Math.cos(gorgeAng),
      dy: Math.sin(gorgeAng),
      offset: rng.range(-2.2, 2.2),
      halfW: rng.range(3.2, 4.4),
    };
  } else {
    // valley-wide: huge sweeping valley with gentle outer canyon rims and a winding creek
    lobes.push({ x: cx, y: cy, r: width * 0.46 });
    const creekAng = rng.range(0, Math.PI);
    const cdx = Math.cos(creekAng);
    const cdy = Math.sin(creekAng);
    const cpx = -cdy;
    const cpy = cdx;
    for (let i = -2; i <= 2; i++) {
      const along = i * (width * 0.085);
      const bend = Math.sin(i * 0.9) * 3.4;
      ponds.push({
        x: cx + cdx * along + cpx * bend,
        y: cy + cdy * along + cpy * bend,
        r: 2.35,
        depth: 1.15,
      });
    }
  }

  const cliffAngle = rng.range(0, Math.PI * 2);
  const cliffDx = Math.cos(cliffAngle);
  const cliffDy = Math.sin(cliffAngle);

  for (let y = 0; y < height; y++) {
    const row: TerrainCell[] = [];
    for (let x = 0; x < width; x++) {
      let influence = 0;
      for (const l of lobes) {
        const d = Math.hypot(x + 0.5 - l.x, y + 0.5 - l.y);
        const raw = Math.max(0, 1 - d / l.r);
        const val = raw + (l.boost ?? 0) * raw;
        influence = Math.max(influence, val);
      }

      const n = fbm(x, y, seed);
      let hVal = influence * 0.9 + (n - 0.35) * 0.42;

      if (
        level.layout === 'park-open' ||
        level.layout === 'park-pond' ||
        level.layout === 'park-twin-pond' ||
        level.layout === 'park-meadow'
      ) {
        hVal = Math.min(hVal, 0.52);
      } else if (level.layout === 'park-cliff') {
        const proj = (x + 0.5 - cx) * cliffDx + (y + 0.5 - cy) * cliffDy;
        if (proj > 2.2) {
          hVal += Math.min(0.46, (proj - 2.2) * 0.09);
        }
      } else if (level.layout === 'mountain-ridge' || level.layout === 'mountain-peaks') {
        // Sharp ridged noise + towering pyramidal spires + deep alpine gorge
        const ridgeNoise = 1 - Math.abs(fbm(x + 19, y + 7, seed + 55) * 2 - 1);
        let spireBoost = 0;
        for (const sp of mountainSpireList) {
          const sd = Math.hypot(x + 0.5 - sp.x, y + 0.5 - sp.y);
          if (sd < sp.r) {
            const t = 1 - sd / sp.r;
            spireBoost = Math.max(spireBoost, Math.pow(t, 1.25) * sp.h);
          }
        }
        hVal = influence * 0.55 + spireBoost + ridgeNoise * 0.42;
        if (mountainGorge) {
          const perp = Math.abs((x + 0.5 - cx) * mountainGorge.dx + (y + 0.5 - cy) * mountainGorge.dy - mountainGorge.offset);
          if (perp < mountainGorge.halfW) {
            const cut = 1 - perp / mountainGorge.halfW;
            hVal -= cut * 0.72;
          }
        }
      } else if (level.layout === 'valley-wide') {
        const distFromCenter = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / (width * 0.46);
        if (distFromCenter < 0.72) {
          hVal = 0.28 + n * 0.24;
        } else {
          hVal = 0.42 + (distFromCenter - 0.72) * 1.15 + n * 0.22;
        }
      }

      for (const p of ponds) {
        const pd = Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y);
        if (pd < p.r) {
          hVal -= (1 - pd / p.r) * p.depth;
        }
      }

      const edgeDist = Math.min(x, y, width - 1 - x, height - 1 - y);
      if (edgeDist < 2) {
        hVal = -1;
      } else if (edgeDist === 2) {
        hVal -= 0.25;
      }

      let elevation = 0;
      let type: TileType = 'water';
      if (hVal > 0.17) {
        if (level.layout === 'mountain-ridge' || level.layout === 'mountain-peaks') {
          // Dramatic steep alpine tiers up to elevation 9
          elevation = Math.max(1, Math.min(9, Math.floor((hVal - 0.15) * 4.4) + 1));
        } else {
          if (hVal < 0.34) elevation = 1;
          else if (hVal < 0.54) elevation = 2;
          else if (hVal < 0.74) elevation = 3;
          else if (hVal < 0.96) elevation = 4;
          else elevation = 5;
        }

        type = n > 0.56 ? 'rough' : 'fairway';
      }
      row.push({ type, elevation });
    }
    cells.push(row);
  }

  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      let landN = 0;
      if (cells[y - 1][x].elevation > 0) landN++;
      if (cells[y + 1][x].elevation > 0) landN++;
      if (cells[y][x - 1].elevation > 0) landN++;
      if (cells[y][x + 1].elevation > 0) landN++;
      if (cells[y][x].elevation === 0 && landN === 4) {
        cells[y][x] = { type: 'fairway', elevation: 1 };
      } else if (cells[y][x].elevation > 0 && landN === 0) {
        cells[y][x] = { type: 'water', elevation: 0 };
      }
    }
  }

  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      if (cells[y][x].elevation === 1) {
        const nearWater =
          cells[y - 1][x].elevation === 0 ||
          cells[y + 1][x].elevation === 0 ||
          cells[y][x - 1].elevation === 0 ||
          cells[y][x + 1].elevation === 0;
        if (nearWater && fbm(x + 31, y + 17, seed) > 0.45) {
          cells[y][x].type = 'sand';
        }
      }
    }
  }

  const candidateTiles: Array<{ x: number; y: number; elev: number }> = [];
  for (let y = 3; y < height - 3; y++) {
    for (let x = 3; x < width - 3; x++) {
      const c = cells[y][x];
      if (c.elevation >= 1 && c.type !== 'sand') {
        let landNeighbors = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (cells[y + dy][x + dx].elevation >= 1) landNeighbors++;
          }
        }
        if (landNeighbors >= 7) {
          candidateTiles.push({ x, y, elev: c.elevation });
        }
      }
    }
  }

  const vertexHeights = buildVertexHeights(cells, width, height);

  // For mountain courses, amplify vertical relief into dramatic steep alpine crags & soaring peaks
  if (level.layout === 'mountain-ridge' || level.layout === 'mountain-peaks') {
    for (let vy = 0; vy <= height; vy++) {
      for (let vx = 0; vx <= width; vx++) {
        const z = vertexHeights[vy][vx];
        if (z > 0.45) {
          vertexHeights[vy][vx] = 0.45 + Math.pow(z - 0.45, 1.18) * 1.65;
        }
      }
    }
  }

  let teeTile = candidateTiles[0] ?? { x: Math.floor(cx), y: Math.floor(cy), elev: 1 };
  let bestTeeScore = -Infinity;
  for (const t of candidateTiles) {
    const d = Math.hypot(t.x - cx, t.y - cy);
    const targetDist = level.layout === 'valley-wide' ? width * 0.28 : width * 0.16;
    const score = -Math.abs(d - targetDist) * 0.8 + rng.range(-1.4, 1.4);
    if (score > bestTeeScore) {
      bestTeeScore = score;
      teeTile = t;
    }
  }
  cells[teeTile.y][teeTile.x].type = 'tee';
  const teeWx = teeTile.x + 0.5;
  const teeWy = teeTile.y + 0.5;
  const tee: Vec3 = {
    x: teeWx,
    y: teeWy,
    z: sampleMeshSurface(vertexHeights, width, height, teeWx, teeWy).z,
  };

  const baskets: Basket[] = [];
  const shuffled = [...candidateTiles].sort(() => rng.next() - 0.5);
  const minSpacing = level.minBasketSpacing;
  const minDistFromTee = level.minDistFromTee;

  for (let bIdx = 0; bIdx < level.basketCount; bIdx++) {
    let chosen: { x: number; y: number; elev: number } | null = null;
    for (let attempt = 0; attempt < 5 && !chosen; attempt++) {
      const spacing = Math.max(4.5, minSpacing - attempt * 1.4);
      const teeMin = Math.max(4.0, minDistFromTee - attempt * 1.1);
      for (const t of shuffled) {
        const dTee = Math.hypot(t.x + 0.5 - tee.x, t.y + 0.5 - tee.y);
        if (dTee < teeMin) continue;
        if (baskets.some((b) => Math.hypot(t.x + 0.5 - b.x, t.y + 0.5 - b.y) < spacing)) continue;
        chosen = t;
        break;
      }
    }
    if (!chosen) {
      chosen = shuffled[bIdx % Math.max(1, shuffled.length)] ?? teeTile;
    }
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = chosen.x + dx;
        const ny = chosen.y + dy;
        if (cells[ny]?.[nx] && cells[ny][nx].elevation >= 1 && cells[ny][nx].type !== 'tee') {
          cells[ny][nx].type = 'fairway';
        }
      }
    }
    const meta = BASKET_PALETTE[bIdx % BASKET_PALETTE.length];
    const bWx = chosen.x + 0.5;
    const bWy = chosen.y + 0.5;
    baskets.push({
      id: bIdx,
      name: meta.name,
      color: meta.color,
      emoji: meta.emoji,
      x: bWx,
      y: bWy,
      z: sampleMeshSurface(vertexHeights, width, height, bWx, bWy).z,
      sunk: false,
      strokesToSink: 0,
      sinkOrder: 0,
      chainSwing: 0,
      chainSwingVel: 0,
      vanishProgress: 0,
    });
  }

  const isClearOfKeyPoints = (wx: number, wy: number, minDist: number): boolean => {
    if (Math.hypot(wx - tee.x, wy - tee.y) < minDist + 0.6) return false;
    for (const b of baskets) {
      if (Math.hypot(wx - b.x, wy - b.y) < minDist) return false;
    }
    return true;
  };

  const trees: TreeProp[] = [];
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const c = cells[y][x];
      if (c.elevation === 0 || c.type === 'tee' || c.type === 'sand') continue;
      const baseChance = c.type === 'rough' ? 0.24 : 0.055;
      if (rng.next() > baseChance * level.treeDensity) continue;
      const wx = x + rng.range(0.22, 0.78);
      const wy = y + rng.range(0.22, 0.78);
      if (!isClearOfKeyPoints(wx, wy, 2.2)) continue;
      if (trees.some((tr) => Math.hypot(tr.x - wx, tr.y - wy) < 0.95)) continue;

      const roll = rng.next();
      const kind: TreeProp['kind'] =
        level.zone === 'mountains'
          ? roll < 0.78
            ? 'pine'
            : 'bush'
          : roll < 0.56
            ? 'pine'
            : roll < 0.86
              ? 'birch'
              : 'bush';
      trees.push({
        x: wx,
        y: wy,
        z: sampleMeshSurface(vertexHeights, width, height, wx, wy).z,
        kind,
        height: kind === 'pine' ? rng.range(1.65, 2.35) : kind === 'birch' ? rng.range(1.4, 1.95) : rng.range(0.55, 0.8),
        canopyRadius: kind === 'pine' ? rng.range(0.48, 0.68) : kind === 'birch' ? rng.range(0.52, 0.72) : rng.range(0.36, 0.48),
        trunkRadius: kind === 'bush' ? 0.08 : 0.14,
        swayPhase: rng.range(0, Math.PI * 2),
        tint: rng.range(-1, 1),
      });
    }
  }

  const rocks: RockProp[] = [];
  for (let i = 0; i < level.rockCount; i++) {
    if (candidateTiles.length === 0) break;
    const t = rng.pick(candidateTiles);
    const wx = t.x + rng.range(0.25, 0.75);
    const wy = t.y + rng.range(0.25, 0.75);
    if (!isClearOfKeyPoints(wx, wy, 1.6)) continue;
    if (trees.some((tr) => Math.hypot(tr.x - wx, tr.y - wy) < 0.85)) continue;
    if (rocks.some((rk) => Math.hypot(rk.x - wx, rk.y - wy) < 1.1)) continue;
    rocks.push({
      x: wx,
      y: wy,
      z: sampleMeshSurface(vertexHeights, width, height, wx, wy).z,
      radius: level.zone === 'mountains' ? rng.range(0.26, 0.44) : rng.range(0.22, 0.34),
      height: level.zone === 'mountains' ? rng.range(0.26, 0.46) : rng.range(0.2, 0.32),
    });
  }

  const mph = level.windMph;
  const angle = rng.range(0, Math.PI * 2);
  const worldSpeed = mph * 0.24;
  const wind: WindState = {
    vx: Math.cos(angle) * worldSpeed,
    vy: Math.sin(angle) * worldSpeed,
    mph,
    angle,
  };

  return {
    id: `campaign-${level.id}`,
    mode: 'campaign',
    levelId: level.id,
    zoneName: ZONES[level.zone].name,
    strokeLimit: level.strokeLimit,
    archetype: level.name,
    dateLabel: `${ZONES[level.zone].name} ${level.index}`,
    seed,
    width,
    height,
    cells,
    vertexHeights,
    tee,
    baskets,
    trees,
    rocks,
    wind,
    par: level.strokeLimit,
  };
}
