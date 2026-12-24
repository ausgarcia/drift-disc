import { ZoneId } from './levels';

export type RGB = [number, number, number];

export type BiomeFeatureKind =
  | 'mountain-range'
  | 'island-cluster'
  | 'park-ponds'
  | 'valley-river'
  | 'pine-trees';

/**
 * Expandable biome specification for the low-poly world map background.
 * To add a new zone to the map, simply append a new BiomeRegionSpec to BIOME_REGIONS.
 */
export interface BiomeRegionSpec {
  zoneId: ZoneId;
  centerX: number;
  centerY: number;
  radiusX: number;
  radiusY: number;
  /** Faceted ground palette: [low, mid, high] */
  lowColor: RGB;
  midColor: RGB;
  highColor: RGB;
  /** Relative relief height & facet contrast */
  relief: number;
  /** Optional low-poly 2.5D landmark generators for this region */
  features: BiomeFeatureKind[];
}

export const BIOME_REGIONS: BiomeRegionSpec[] = [
  {
    zoneId: 'park',
    centerX: 0,
    centerY: -135,
    radiusX: 255,
    radiusY: 265,
    lowColor: [24, 62, 54],
    midColor: [36, 92, 74],
    highColor: [56, 128, 96],
    relief: 0.45,
    features: ['park-ponds', 'pine-trees'],
  },
  {
    zoneId: 'islands',
    centerX: 485,
    centerY: -125,
    radiusX: 345,
    radiusY: 270,
    lowColor: [13, 46, 76],
    midColor: [20, 74, 114],
    highColor: [34, 108, 148],
    relief: 0.28,
    features: ['island-cluster'],
  },
  {
    zoneId: 'mountains',
    centerX: -485,
    centerY: -125,
    radiusX: 345,
    radiusY: 275,
    lowColor: [35, 42, 72],
    midColor: [58, 68, 108],
    highColor: [98, 110, 156],
    relief: 1.35,
    features: ['mountain-range', 'pine-trees'],
  },
  {
    zoneId: 'valley',
    centerX: 0,
    centerY: 455,
    radiusX: 340,
    radiusY: 300,
    lowColor: [74, 52, 26],
    midColor: [118, 82, 36],
    highColor: [164, 116, 48],
    relief: 0.72,
    features: ['valley-river'],
  },
];

interface PolyTri {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  fill: string;
  stroke: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface WorldMapMesh {
  groundTris: PolyTri[];
  landmarkTris: PolyTri[];
}

function hash2(x: number, y: number, seed = 1337): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smoothNoise(wx: number, wy: number, scale: number, seed: number): number {
  const x = wx / scale;
  const y = wy / scale;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm2(wx: number, wy: number, seed: number): number {
  return (
    smoothNoise(wx, wy, 220, seed) * 0.58 +
    smoothNoise(wx, wy, 95, seed + 41) * 0.29 +
    smoothNoise(wx, wy, 44, seed + 89) * 0.13
  );
}

function rgbStr(c: RGB, shade = 1, alpha = 1): string {
  const r = Math.max(0, Math.min(255, Math.round(c[0] * shade)));
  const g = Math.max(0, Math.min(255, Math.round(c[1] * shade)));
  const b = Math.max(0, Math.min(255, Math.round(c[2] * shade)));
  return alpha >= 0.999 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
}

function lerpRgb(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function makeTri(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  fill: string,
  stroke = 'rgba(255,255,255,0.04)',
): PolyTri {
  return {
    x0,
    y0,
    x1,
    y1,
    x2,
    y2,
    fill,
    stroke,
    minX: Math.min(x0, x1, x2),
    maxX: Math.max(x0, x1, x2),
    minY: Math.min(y0, y1, y2),
    maxY: Math.max(y0, y1, y2),
  };
}

function sampleBiomeBlend(wx: number, wy: number): {
  low: RGB;
  mid: RGB;
  high: RGB;
  relief: number;
  dominant: BiomeRegionSpec | null;
} {
  // Neutral deep twilight base outside named biomes
  const baseLow: RGB = [13, 24, 38];
  const baseMid: RGB = [19, 34, 52];
  const baseHigh: RGB = [28, 48, 70];

  let totalW = 0.22;
  let low: RGB = [baseLow[0] * totalW, baseLow[1] * totalW, baseLow[2] * totalW];
  let mid: RGB = [baseMid[0] * totalW, baseMid[1] * totalW, baseMid[2] * totalW];
  let high: RGB = [baseHigh[0] * totalW, baseHigh[1] * totalW, baseHigh[2] * totalW];
  let relief = 0.25 * totalW;
  let dominant: BiomeRegionSpec | null = null;
  let maxW = 0.12;

  for (const reg of BIOME_REGIONS) {
    const dx = (wx - reg.centerX) / reg.radiusX;
    const dy = (wy - reg.centerY) / reg.radiusY;
    const d2 = dx * dx + dy * dy;
    const w = Math.exp(-d2 * 1.45);
    if (w < 0.01) continue;
    totalW += w;
    low[0] += reg.lowColor[0] * w;
    low[1] += reg.lowColor[1] * w;
    low[2] += reg.lowColor[2] * w;
    mid[0] += reg.midColor[0] * w;
    mid[1] += reg.midColor[1] * w;
    mid[2] += reg.midColor[2] * w;
    high[0] += reg.highColor[0] * w;
    high[1] += reg.highColor[1] * w;
    high[2] += reg.highColor[2] * w;
    relief += reg.relief * w;
    if (w > maxW) {
      maxW = w;
      dominant = reg;
    }
  }

  return {
    low: [low[0] / totalW, low[1] / totalW, low[2] / totalW],
    mid: [mid[0] / totalW, mid[1] / totalW, mid[2] / totalW],
    high: [high[0] / totalW, high[1] / totalW, high[2] / totalW],
    relief: relief / totalW,
    dominant,
  };
}

function addLowPolyMountainPeak(
  out: PolyTri[],
  cx: number,
  cy: number,
  baseW: number,
  height: number,
  seed: number,
): void {
  const apexX = cx + (hash2(Math.round(cx), Math.round(cy), seed) - 0.5) * baseW * 0.18;
  const apexY = cy - height;
  const leftX = cx - baseW * 0.52;
  const leftY = cy + baseW * 0.14;
  const midX = cx + (hash2(Math.round(cx) + 7, Math.round(cy), seed) - 0.5) * baseW * 0.16;
  const midY = cy + baseW * 0.24;
  const rightX = cx + baseW * 0.54;
  const rightY = cy + baseW * 0.12;

  // Lit left slope & shaded right slope
  out.push(makeTri(apexX, apexY, leftX, leftY, midX, midY, 'rgba(116, 132, 186, 0.78)', 'rgba(185, 202, 245, 0.18)'));
  out.push(makeTri(apexX, apexY, midX, midY, rightX, rightY, 'rgba(54, 64, 104, 0.84)', 'rgba(20, 28, 52, 0.25)'));

  // Snow cap facets (top 36% of peak)
  const capT = 0.36;
  const clX = apexX + (leftX - apexX) * capT;
  const clY = apexY + (leftY - apexY) * capT;
  const cmX = apexX + (midX - apexX) * (capT * 1.12);
  const cmY = apexY + (midY - apexY) * (capT * 1.12);
  const crX = apexX + (rightX - apexX) * capT;
  const crY = apexY + (rightY - apexY) * capT;
  out.push(makeTri(apexX, apexY, clX, clY, cmX, cmY, 'rgba(232, 242, 255, 0.85)', 'rgba(255,255,255,0.22)'));
  out.push(makeTri(apexX, apexY, cmX, cmY, crX, crY, 'rgba(176, 194, 232, 0.82)', 'rgba(140,160,210,0.2)'));
}

function addLowPolyPine(out: PolyTri[], cx: number, cy: number, s: number, tint: 'emerald' | 'alpine'): void {
  const lit = tint === 'emerald' ? 'rgba(62, 152, 114, 0.76)' : 'rgba(68, 96, 132, 0.72)';
  const dark = tint === 'emerald' ? 'rgba(30, 86, 66, 0.82)' : 'rgba(36, 54, 82, 0.8)';
  out.push(makeTri(cx, cy - s * 1.5, cx - s * 0.65, cy, cx, cy + s * 0.16, lit, 'rgba(0,0,0,0)'));
  out.push(makeTri(cx, cy - s * 1.5, cx, cy + s * 0.16, cx + s * 0.65, cy, dark, 'rgba(0,0,0,0)'));
}

function addLowPolyIsland(out: PolyTri[], cx: number, cy: number, rx: number, ry: number, seed: number): void {
  const segs = 7;
  const sandPts: Array<{ x: number; y: number }> = [];
  const grassPts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const jitter = 0.78 + hash2(i + Math.round(cx), Math.round(cy), seed) * 0.36;
    sandPts.push({ x: cx + Math.cos(a) * rx * jitter, y: cy + Math.sin(a) * ry * jitter });
    grassPts.push({ x: cx + Math.cos(a) * rx * jitter * 0.68, y: cy + Math.sin(a) * ry * jitter * 0.68 - 3 });
  }
  const peakX = cx - rx * 0.08;
  const peakY = cy - ry * 0.18;

  for (let i = 0; i < segs; i++) {
    const j = (i + 1) % segs;
    const lit = i < segs / 2;
    // Sandy beach ring
    out.push(
      makeTri(
        cx,
        cy,
        sandPts[i].x,
        sandPts[i].y,
        sandPts[j].x,
        sandPts[j].y,
        lit ? 'rgba(218, 194, 134, 0.56)' : 'rgba(176, 150, 98, 0.54)',
        'rgba(255, 244, 210, 0.1)',
      ),
    );
    // Raised emerald island interior
    out.push(
      makeTri(
        peakX,
        peakY,
        grassPts[i].x,
        grassPts[i].y,
        grassPts[j].x,
        grassPts[j].y,
        lit ? 'rgba(66, 154, 126, 0.74)' : 'rgba(40, 108, 92, 0.76)',
        'rgba(120, 220, 190, 0.12)',
      ),
    );
  }
}

function addLowPolyPond(out: PolyTri[], cx: number, cy: number, rx: number, ry: number, seed: number): void {
  const segs = 7;
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const j = 0.8 + hash2(i * 3, Math.round(cx + cy), seed) * 0.32;
    pts.push({ x: cx + Math.cos(a) * rx * j, y: cy + Math.sin(a) * ry * j });
  }
  for (let i = 0; i < segs; i++) {
    const j = (i + 1) % segs;
    const shade = i % 2 === 0 ? 'rgba(46, 154, 194, 0.68)' : 'rgba(32, 124, 166, 0.72)';
    out.push(makeTri(cx, cy, pts[i].x, pts[i].y, pts[j].x, pts[j].y, shade, 'rgba(155, 228, 255, 0.16)'));
  }
}

function addValleyRiver(out: PolyTri[], cx: number, cy: number): void {
  const steps = 11;
  let prevL = { x: 0, y: 0 };
  let prevR = { x: 0, y: 0 };
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = cy - 235 + t * 500;
    const x = cx + Math.sin(t * Math.PI * 2.2 + 0.5) * 92;
    const halfW = 14 + Math.sin(t * Math.PI) * 9;
    const curL = { x: x - halfW, y };
    const curR = { x: x + halfW, y };
    if (i > 0) {
      out.push(makeTri(prevL.x, prevL.y, prevR.x, prevR.y, curL.x, curL.y, 'rgba(52, 148, 178, 0.56)', 'rgba(148, 225, 245, 0.12)'));
      out.push(makeTri(prevR.x, prevR.y, curR.x, curR.y, curL.x, curL.y, 'rgba(36, 118, 148, 0.58)', 'rgba(148, 225, 245, 0.1)'));
    }
    prevL = curL;
    prevR = curR;
  }
}

/**
 * Builds the entire low-poly world map mesh + zone landmarks once at startup.
 */
export function buildWorldMapMesh(): WorldMapMesh {
  const minX = -1080;
  const maxX = 1080;
  const minY = -660;
  const maxY = 940;
  const step = 64;

  const cols = Math.ceil((maxX - minX) / step) + 1;
  const rows = Math.ceil((maxY - minY) / step) + 1;

  const pts: Array<Array<{ x: number; y: number; h: number }>> = [];
  for (let r = 0; r < rows; r++) {
    const row: Array<{ x: number; y: number; h: number }> = [];
    for (let c = 0; c < cols; c++) {
      const bx = minX + c * step;
      const by = minY + r * step;
      const jx = (hash2(c, r, 701) - 0.5) * step * 0.58;
      const jy = (hash2(c, r, 919) - 0.5) * step * 0.58;
      const wx = bx + jx;
      const wy = by + jy;
      const blend = sampleBiomeBlend(wx, wy);
      const n = fbm2(wx, wy, 404);
      const h = (n - 0.42) * 42 * blend.relief;
      row.push({ x: wx, y: wy, h });
    }
    pts.push(row);
  }

  const groundTris: PolyTri[] = [];
  const lightX = -0.52;
  const lightY = -0.48;
  const lightZ = 0.7;

  const pushGroundTri = (
    p0: { x: number; y: number; h: number },
    p1: { x: number; y: number; h: number },
    p2: { x: number; y: number; h: number },
  ): void => {
    const cx = (p0.x + p1.x + p2.x) / 3;
    const cy = (p0.y + p1.y + p2.y) / 3;
    const blend = sampleBiomeBlend(cx, cy);

    // Pseudo-3D triangle normal for crisp low-poly faceted lighting
    const ux = p1.x - p0.x;
    const uy = p1.y - p0.y;
    const uz = (p1.h - p0.h) * 2.2;
    const vx = p2.x - p0.x;
    const vy = p2.y - p0.y;
    const vz = (p2.h - p0.h) * 2.2;

    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    if (nz < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    const ndotl = Math.max(0.18, Math.min(1.0, nx * lightX + ny * lightY + nz * lightZ));
    const avgH = (p0.h + p1.h + p2.h) / 3;
    const hNorm = Math.max(0, Math.min(1, 0.5 + avgH / 26));
    const baseColor =
      hNorm < 0.5
        ? lerpRgb(blend.low, blend.mid, hNorm * 2)
        : lerpRgb(blend.mid, blend.high, (hNorm - 0.5) * 2);

    const shade = 0.72 + ndotl * 0.48;
    const fill = rgbStr(baseColor, shade, 0.96);
    const stroke = rgbStr(baseColor, shade * 1.12, 0.22);
    groundTris.push(makeTri(p0.x, p0.y, p1.x, p1.y, p2.x, p2.y, fill, stroke));
  };

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const p00 = pts[r][c];
      const p10 = pts[r][c + 1];
      const p11 = pts[r + 1][c + 1];
      const p01 = pts[r + 1][c];
      if ((r + c) % 2 === 0) {
        pushGroundTri(p00, p10, p11);
        pushGroundTri(p00, p11, p01);
      } else {
        pushGroundTri(p00, p10, p01);
        pushGroundTri(p10, p11, p01);
      }
    }
  }

  // Generate declarative low-poly landmarks for each biome region
  const landmarkTris: PolyTri[] = [];
  for (const reg of BIOME_REGIONS) {
    for (const feat of reg.features) {
      if (feat === 'mountain-range') {
        const peaks = [
          { dx: -165, dy: -135, w: 135, h: 108 },
          { dx: -55, dy: -165, w: 155, h: 128 },
          { dx: 70, dy: -130, w: 130, h: 98 },
          { dx: -215, dy: -15, w: 140, h: 112 },
          { dx: -95, dy: -30, w: 150, h: 122 },
          { dx: 45, dy: -5, w: 120, h: 90 },
          { dx: -150, dy: 115, w: 130, h: 96 },
          { dx: -25, dy: 125, w: 118, h: 86 },
        ];
        for (let i = 0; i < peaks.length; i++) {
          const pk = peaks[i];
          addLowPolyMountainPeak(
            landmarkTris,
            reg.centerX + pk.dx,
            reg.centerY + pk.dy,
            pk.w,
            pk.h,
            300 + i * 17,
          );
        }
      } else if (feat === 'island-cluster') {
        const islands = [
          { dx: -170, dy: -20, rx: 52, ry: 34 },
          { dx: -65, dy: -110, rx: 64, ry: 40 },
          { dx: 80, dy: -125, rx: 58, ry: 38 },
          { dx: -30, dy: 75, rx: 62, ry: 40 },
          { dx: 115, dy: 15, rx: 68, ry: 44 },
          { dx: 205, dy: -60, rx: 54, ry: 35 },
          { dx: 195, dy: 105, rx: 50, ry: 32 },
        ];
        for (let i = 0; i < islands.length; i++) {
          const isl = islands[i];
          addLowPolyIsland(
            landmarkTris,
            reg.centerX + isl.dx,
            reg.centerY + isl.dy,
            isl.rx,
            isl.ry,
            500 + i * 29,
          );
        }
      } else if (feat === 'park-ponds') {
        addLowPolyPond(landmarkTris, reg.centerX + 95, reg.centerY - 10, 44, 28, 701);
        addLowPolyPond(landmarkTris, reg.centerX + 82, reg.centerY - 135, 34, 22, 719);
      } else if (feat === 'valley-river') {
        addValleyRiver(landmarkTris, reg.centerX, reg.centerY);
        // Subtle warm canyon rim facets flanking the golden valley
        const rims = [
          { dx: -230, dy: -45, w: 120, h: 64 },
          { dx: -215, dy: 115, w: 130, h: 72 },
          { dx: 235, dy: -35, w: 125, h: 66 },
          { dx: 220, dy: 125, w: 135, h: 74 },
        ];
        for (const rm of rims) {
          const cx = reg.centerX + rm.dx;
          const cy = reg.centerY + rm.dy;
          landmarkTris.push(
            makeTri(
              cx,
              cy - rm.h,
              cx - rm.w * 0.5,
              cy + 14,
              cx,
              cy + 22,
              'rgba(196, 138, 62, 0.52)',
              'rgba(248, 206, 128, 0.14)',
            ),
          );
          landmarkTris.push(
            makeTri(
              cx,
              cy - rm.h,
              cx,
              cy + 22,
              cx + rm.w * 0.5,
              cy + 12,
              'rgba(126, 82, 34, 0.58)',
              'rgba(80, 50, 18, 0.16)',
            ),
          );
        }
      } else if (feat === 'pine-trees') {
        const tint = reg.zoneId === 'mountains' ? 'alpine' : 'emerald';
        for (let i = 0; i < 18; i++) {
          const a = hash2(i, 11, reg.zoneId.length * 97) * Math.PI * 2;
          const dist = 0.25 + hash2(i, 29, reg.zoneId.length * 53) * 0.68;
          const tx = reg.centerX + Math.cos(a) * reg.radiusX * dist * 0.85;
          const ty = reg.centerY + Math.sin(a) * reg.radiusY * dist * 0.85;
          const sz = 11 + hash2(i, 43, 88) * 8;
          addLowPolyPine(landmarkTris, tx, ty, sz, tint);
        }
      }
    }
  }

  return { groundTris, landmarkTris };
}

export function renderWorldMapMesh(
  ctx: CanvasRenderingContext2D,
  mesh: WorldMapMesh,
  panX: number,
  panY: number,
  zoom: number,
  viewW: number,
  viewH: number,
): void {
  const halfW = viewW * 0.5;
  const halfH = viewH * 0.5;
  const worldMinX = panX - halfW / zoom - 80;
  const worldMaxX = panX + halfW / zoom + 80;
  const worldMinY = panY - halfH / zoom - 80;
  const worldMaxY = panY + halfH / zoom + 80;

  const drawList = (list: PolyTri[]): void => {
    ctx.lineWidth = Math.max(0.6, 0.9 * zoom);
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (t.maxX < worldMinX || t.minX > worldMaxX || t.maxY < worldMinY || t.minY > worldMaxY) {
        continue;
      }
      const x0 = halfW + (t.x0 - panX) * zoom;
      const y0 = halfH + (t.y0 - panY) * zoom;
      const x1 = halfW + (t.x1 - panX) * zoom;
      const y1 = halfH + (t.y1 - panY) * zoom;
      const x2 = halfW + (t.x2 - panX) * zoom;
      const y2 = halfH + (t.y2 - panY) * zoom;

      ctx.fillStyle = t.fill;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.closePath();
      ctx.fill();
      if (t.stroke !== 'rgba(0,0,0,0)') {
        ctx.strokeStyle = t.stroke;
        ctx.stroke();
      }
    }
  };

  drawList(mesh.groundTris);
  drawList(mesh.landmarkTris);
}
