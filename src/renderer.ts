import { ELEVATION_STEP, getTerrainHeightAt } from './courseGen';
import { THROW_RELEASE_HEIGHT } from './physics';
import {
  ActiveDisc,
  Basket,
  Course,
  Particle,
  RockProp,
  TerrainStyle,
  ThemeMode,
  TileType,
  TreeProp,
  Vec2,
  Vec3,
  WindRibbon,
  WindState,
} from './types';

export interface Camera {
  /** World point centered on screen */
  x: number;
  y: number;
  zoom: number;
  yaw: number;
  targetX: number;
  targetY: number;
  targetZoom: number;
  targetYaw: number;
}

export interface AimState {
  dragging: boolean;
  aimAngle: number;
  power: number;
  previewPoints: Vec3[];
  pullScreenX: number;
  pullScreenY: number;
}

interface Palette {
  bgTop: string;
  bgBottom: string;
  waterRipple: string;
  waterShore: string;
  fairway: [string, string, string, string];
  rough: [string, string, string, string];
  green: string;
  sand: string;
  tee: string;
  cliffLeft: string;
  cliffRight: string;
  sandCliffLeft: string;
  sandCliffRight: string;
  pineLight: string;
  pineDark: string;
  birchLight: string;
  birchDark: string;
  trunk: string;
  birchTrunk: string;
  rockLight: string;
  rockDark: string;
  shadow: string;
  windRibbon: string;
  aimDot: string;
  aimGround: string;
}

const PALETTES: Record<ThemeMode, Palette> = {
  dusk: {
    bgTop: '#101726',
    bgBottom: '#1c2b44',
    waterRipple: 'rgba(130, 185, 235, 0.14)',
    waterShore: 'rgba(155, 210, 245, 0.24)',
    fairway: ['#3b7561', '#45876e', '#50997c', '#5ca889'],
    rough: ['#285449', '#2f6154', '#376f5f', '#407c6a'],
    green: '#62b38f',
    sand: '#c9b086',
    tee: '#d99e66',
    cliffLeft: '#2b394d',
    cliffRight: '#1f2a3a',
    sandCliffLeft: '#8f7b5b',
    sandCliffRight: '#706046',
    pineLight: '#336b58',
    pineDark: '#214c3e',
    birchLight: '#5a9e79',
    birchDark: '#3c7559',
    trunk: '#5c4234',
    birchTrunk: '#cfc9be',
    rockLight: '#738294',
    rockDark: '#4f5c6b',
    shadow: 'rgba(6, 10, 18, 0.36)',
    windRibbon: 'rgba(205, 230, 255, 0.34)',
    aimDot: '#ffe79e',
    aimGround: 'rgba(255, 231, 158, 0.28)',
  },
  autumn: {
    bgTop: '#161b24',
    bgBottom: '#24313d',
    waterRipple: 'rgba(235, 195, 145, 0.15)',
    waterShore: 'rgba(245, 208, 160, 0.26)',
    fairway: ['#6d7a46', '#7d8a4f', '#8e9958', '#a3a862'],
    rough: ['#4e5934', '#59653b', '#667342', '#73804b'],
    green: '#95a85c',
    sand: '#d4b383',
    tee: '#c97e4a',
    cliffLeft: '#4a3a33',
    cliffRight: '#362924',
    sandCliffLeft: '#967c5a',
    sandCliffRight: '#755f44',
    pineLight: '#c96b38',
    pineDark: '#964724',
    birchLight: '#e3a646',
    birchDark: '#ba7c29',
    trunk: '#593b2e',
    birchTrunk: '#d9cfc1',
    rockLight: '#8c837a',
    rockDark: '#635c55',
    shadow: 'rgba(18, 12, 8, 0.36)',
    windRibbon: 'rgba(255, 224, 178, 0.36)',
    aimDot: '#ffe49c',
    aimGround: 'rgba(255, 224, 156, 0.3)',
  },
  sakura: {
    bgTop: '#1a1629',
    bgBottom: '#2c2545',
    waterRipple: 'rgba(245, 195, 225, 0.16)',
    waterShore: 'rgba(255, 210, 232, 0.26)',
    fairway: ['#49786b', '#548779', '#619687', '#70a697'],
    rough: ['#335952', '#3c665e', '#46736a', '#508076'],
    green: '#75b5a2',
    sand: '#dfd0c2',
    tee: '#d99892',
    cliffLeft: '#453c59',
    cliffRight: '#332b45',
    sandCliffLeft: '#a6968c',
    sandCliffRight: '#85776f',
    pineLight: '#e08ca7',
    pineDark: '#b86582',
    birchLight: '#f5b8cc',
    birchDark: '#cf8ca4',
    trunk: '#593d47',
    birchTrunk: '#e3d8dc',
    rockLight: '#968fa6',
    rockDark: '#6f6980',
    shadow: 'rgba(14, 10, 24, 0.36)',
    windRibbon: 'rgba(255, 214, 230, 0.38)',
    aimDot: '#fff0c2',
    aimGround: 'rgba(255, 240, 194, 0.3)',
  },
  alpine: {
    bgTop: '#0d1826',
    bgBottom: '#172e45',
    waterRipple: 'rgba(175, 220, 255, 0.18)',
    waterShore: 'rgba(205, 238, 255, 0.3)',
    fairway: ['#366b70', '#427d82', '#529194', '#c9dce3'],
    rough: ['#244d54', '#2c5b63', '#366a73', '#a9c4cf'],
    green: '#69aba8',
    sand: '#b5c2c9',
    tee: '#c99363',
    cliffLeft: '#354554',
    cliffRight: '#24313d',
    sandCliffLeft: '#7d8a94',
    sandCliffRight: '#5e6a73',
    pineLight: '#2c635c',
    pineDark: '#1c4540',
    birchLight: '#8ab8b5',
    birchDark: '#5b8a87',
    trunk: '#4d3b32',
    birchTrunk: '#dde5eb',
    rockLight: '#8899a8',
    rockDark: '#5f6f7d',
    shadow: 'rgba(5, 12, 20, 0.38)',
    windRibbon: 'rgba(215, 240, 255, 0.4)',
    aimDot: '#ffe8a3',
    aimGround: 'rgba(255, 232, 163, 0.3)',
  },
  morning: {
    bgTop: '#8cc7d8',
    bgBottom: '#65abc2',
    waterRipple: 'rgba(255, 255, 255, 0.25)',
    waterShore: 'rgba(255, 255, 255, 0.42)',
    fairway: ['#7cc47f', '#89cf8a', '#97da96', '#a7e3a5'],
    rough: ['#589e66', '#62ab70', '#6db87a', '#78c484'],
    green: '#a0e09b',
    sand: '#eed7a8',
    tee: '#d9a46c',
    cliffLeft: '#a68767',
    cliffRight: '#85694e',
    sandCliffLeft: '#c7ae81',
    sandCliffRight: '#a89066',
    pineLight: '#4b8f5c',
    pineDark: '#336b43',
    birchLight: '#79bf75',
    birchDark: '#559654',
    trunk: '#75533e',
    birchTrunk: '#ece8df',
    rockLight: '#9ea8b3',
    rockDark: '#7a848f',
    shadow: 'rgba(28, 48, 40, 0.22)',
    windRibbon: 'rgba(255, 255, 255, 0.52)',
    aimDot: '#fff8dc',
    aimGround: 'rgba(255, 255, 255, 0.4)',
  },
};

const BASE_TILE_W = 48;
const BASE_TILE_H = 24;
const BASE_Z_SCALE = 26;

export function worldToScreen(
  wx: number,
  wy: number,
  wz: number,
  cam: Camera,
  viewW: number,
  viewH: number,
): Vec2 {
  const tw = BASE_TILE_W * cam.zoom;
  const th = BASE_TILE_H * cam.zoom;
  const zs = BASE_Z_SCALE * cam.zoom;

  const dx = wx - cam.x;
  const dy = wy - cam.y;
  const cos = Math.cos(cam.yaw);
  const sin = Math.sin(cam.yaw);
  const rx = dx * cos - dy * sin;
  const ry = dx * sin + dy * cos;

  return {
    x: viewW * 0.5 + (rx - ry) * (tw * 0.5),
    y: viewH * 0.52 + (rx + ry) * (th * 0.5) - wz * zs,
  };
}

export function worldDepth(wx: number, wy: number, cam: Camera): number {
  const dx = wx - cam.x;
  const dy = wy - cam.y;
  const cos = Math.cos(cam.yaw);
  const sin = Math.sin(cam.yaw);
  const rx = dx * cos - dy * sin;
  const ry = dx * sin + dy * cos;
  return rx + ry;
}

/**
 * Converts a screen drag vector (dx, dy) into a world XY direction angle (radians),
 * accounting for the current camera yaw rotation.
 */
export function screenVecToWorldAngle(sdx: number, sdy: number, camYaw: number): number {
  const a = sdx / (BASE_TILE_W * 0.5);
  const b = sdy / (BASE_TILE_H * 0.5);
  const rx = (a + b) * 0.5;
  const ry = (b - a) * 0.5;
  const cos = Math.cos(camYaw);
  const sin = Math.sin(camYaw);
  const wx = rx * cos + ry * sin;
  const wy = -rx * sin + ry * cos;
  return Math.atan2(wy, wx);
}

/**
 * Converts a screen pan delta (dx, dy) into a world XY pan delta, accounting for cam.yaw & cam.zoom.
 */
export function screenDeltaToWorldDelta(sdx: number, sdy: number, cam: Camera): Vec2 {
  const a = sdx / (BASE_TILE_W * 0.5 * cam.zoom);
  const b = sdy / (BASE_TILE_H * 0.5 * cam.zoom);
  const rx = (a + b) * 0.5;
  const ry = (b - a) * 0.5;
  const cos = Math.cos(cam.yaw);
  const sin = Math.sin(cam.yaw);
  return {
    x: rx * cos + ry * sin,
    y: -rx * sin + ry * cos,
  };
}

/**
 * Converts a world XY vector into screen XY direction (for wind compass & tree sway alignment).
 */
export function worldVecToScreenVec(wx: number, wy: number, camYaw: number): Vec2 {
  const cos = Math.cos(camYaw);
  const sin = Math.sin(camYaw);
  const rx = wx * cos - wy * sin;
  const ry = wx * sin + wy * cos;
  return {
    x: (rx - ry) * (BASE_TILE_W * 0.5),
    y: (rx + ry) * (BASE_TILE_H * 0.5),
  };
}

const TILE_EDGES: ReadonlyArray<{
  cA: number;
  cB: number;
  dx: number;
  dy: number;
}> = [
  { cA: 0, cB: 1, dx: 0, dy: -1 }, // North
  { cA: 1, cB: 2, dx: 1, dy: 0 },  // East
  { cA: 2, cB: 3, dx: 0, dy: 1 },  // South
  { cA: 3, cB: 0, dx: -1, dy: 0 }, // West
];

function shadeHexColor(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  const r = Math.max(0, Math.min(255, Math.round(((num >> 16) & 255) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(((num >> 8) & 255) * factor)));
  const b = Math.max(0, Math.min(255, Math.round((num & 255) * factor)));
  return `rgb(${r}, ${g}, ${b})`;
}

export class GameRenderer {
  private windRibbons: WindRibbon[] = [];

  constructor() {
    this.initWindRibbons();
  }

  private initWindRibbons(): void {
    this.windRibbons = [];
    for (let i = 0; i < 22; i++) {
      this.windRibbons.push({
        x: Math.random() * 26,
        y: Math.random() * 26,
        z: 1.4 + Math.random() * 2.2,
        length: 1.2 + Math.random() * 1.4,
        phase: Math.random() * Math.PI * 2,
        speedMult: 0.7 + Math.random() * 0.6,
        alpha: 0.25 + Math.random() * 0.5,
      });
    }
  }

  updateWindRibbons(wind: WindState, dt: number): void {
    const speed = Math.max(0.6, Math.hypot(wind.vx, wind.vy) * 1.5);
    const dirX = Math.cos(wind.angle);
    const dirY = Math.sin(wind.angle);

    for (const r of this.windRibbons) {
      r.x += dirX * speed * r.speedMult * dt;
      r.y += dirY * speed * r.speedMult * dt;
      r.phase += dt * 3.2;
      if (r.x < -2) r.x += 30;
      if (r.x > 28) r.x -= 30;
      if (r.y < -2) r.y += 30;
      if (r.y > 28) r.y -= 30;
    }
  }

  render(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    course: Course,
    cam: Camera,
    theme: ThemeMode,
    terrainStyle: TerrainStyle,
    time: number,
    lie: Vec3,
    activeDisc: ActiveDisc | null,
    aim: AimState,
    particles: Particle[],
    selectedDiscColor: string,
  ): void {
    const pal = PALETTES[theme];

    // 1. Background ocean gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
    bgGrad.addColorStop(0, pal.bgTop);
    bgGrad.addColorStop(1, pal.bgBottom);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    // Subtle animated water shimmer lines
    ctx.strokeStyle = pal.waterRipple;
    ctx.lineWidth = Math.max(1, 1.4 * cam.zoom);
    ctx.lineCap = 'round';
    for (let i = 0; i < 18; i++) {
      const wx = ((i * 5.7 + time * 0.15) % 28) - 1;
      const wy = ((i * 3.9 + Math.sin(time * 0.5 + i) * 0.4) % 28) - 1;
      const p = worldToScreen(wx, wy, 0, cam, viewW, viewH);
      const len = (18 + (i % 4) * 9) * cam.zoom;
      ctx.beginPath();
      ctx.moveTo(p.x - len * 0.5, p.y);
      ctx.lineTo(p.x + len * 0.5, p.y);
      ctx.stroke();
    }

    // 2. Render terrain according to chosen geometry style
    if (terrainStyle === 'mesh') {
      this.renderMeshTerrain(ctx, viewW, viewH, course, cam, theme, time, pal);
    } else if (terrainStyle === 'hex') {
      this.renderHexTerrain(ctx, viewW, viewH, course, cam, theme, time, pal);
    } else if (terrainStyle === 'contour') {
      this.renderContourTerrain(ctx, viewW, viewH, course, cam, theme, time, pal);
    } else {
      this.renderBlocksTerrain(ctx, viewW, viewH, course, cam, theme, time, pal);
    }

    // 3. Draw aim preview arc
    if (aim.dragging && aim.previewPoints.length > 1) {
      this.drawAimPreview(ctx, course, cam, viewW, viewH, pal, aim, selectedDiscColor);
    }

    // 4. Depth-sorted 3D entities (trees, rocks, baskets, resting/flying disc)
    type DrawItem = { depth: number; draw: () => void };
    const items: DrawItem[] = [];

    for (const rock of course.rocks) {
      items.push({
        depth: worldDepth(rock.x, rock.y, cam),
        draw: () => this.drawRock(ctx, rock, cam, viewW, viewH, pal),
      });
    }

    for (const tree of course.trees) {
      items.push({
        depth: worldDepth(tree.x, tree.y, cam),
        draw: () => this.drawTree(ctx, tree, course.wind, time, cam, viewW, viewH, pal),
      });
    }

    for (const basket of course.baskets) {
      items.push({
        depth: worldDepth(basket.x, basket.y, cam),
        draw: () => this.drawBasket(ctx, basket, time, cam, viewW, viewH, pal, theme),
      });
    }

    if (activeDisc) {
      items.push({
        depth: worldDepth(activeDisc.pos.x, activeDisc.pos.y, cam) + 0.05,
        draw: () => this.drawActiveDisc(ctx, activeDisc, course, cam, viewW, viewH, pal),
      });
    } else {
      items.push({
        depth: worldDepth(lie.x, lie.y, cam) + 0.05,
        draw: () => this.drawRestingDisc(ctx, lie, selectedDiscColor, time, cam, viewW, viewH, pal, aim),
      });
    }

    items.sort((a, b) => a.depth - b.depth);
    for (const it of items) {
      it.draw();
    }

    // 5. Particles
    this.drawParticles(ctx, particles, cam, viewW, viewH);

    // 6. Floating wind ribbons across the island
    this.drawWindRibbons(ctx, course.wind, cam, viewW, viewH, pal);
  }

  private renderBlocksTerrain(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    course: Course,
    cam: Camera,
    theme: ThemeMode,
    time: number,
    pal: Palette,
  ): void {
    const tw = BASE_TILE_W * cam.zoom;
    const th = BASE_TILE_H * cam.zoom;
    const zs = BASE_Z_SCALE * cam.zoom;
    const cos = Math.cos(cam.yaw);
    const sin = Math.sin(cam.yaw);

    const visibleEdges = TILE_EDGES.map((e) => {
      const rnx = e.dx * cos - e.dy * sin;
      const rny = e.dx * sin + e.dy * cos;
      return {
        ...e,
        facing: rnx + rny,
        sideX: rnx - rny,
      };
    }).filter((e) => e.facing > 0.001);

    const tiles: Array<{ x: number; y: number; depth: number }> = [];
    for (let y = 0; y < course.height; y++) {
      for (let x = 0; x < course.width; x++) {
        if (course.cells[y][x].elevation === 0) continue;
        tiles.push({ x, y, depth: worldDepth(x + 0.5, y + 0.5, cam) });
      }
    }
    tiles.sort((a, b) => a.depth - b.depth);

    for (const { x, y } of tiles) {
      const cell = course.cells[y][x];
      const zTop = cell.elevation * ELEVATION_STEP;
      const pCenter = worldToScreen(x + 0.5, y + 0.5, zTop, cam, viewW, viewH);

      if (
        pCenter.x < -tw * 1.6 ||
        pCenter.x > viewW + tw * 1.6 ||
        pCenter.y < -zs * 5.5 ||
        pCenter.y > viewH + zs * 5.5
      ) {
        continue;
      }

      const c0 = worldToScreen(x, y, zTop, cam, viewW, viewH);
      const c1 = worldToScreen(x + 1, y, zTop, cam, viewW, viewH);
      const c2 = worldToScreen(x + 1, y + 1, zTop, cam, viewW, viewH);
      const c3 = worldToScreen(x, y + 1, zTop, cam, viewW, viewH);
      const corners = [c0, c1, c2, c3];

      const nearWater = visibleEdges.some((e) => {
        const nx = x + e.dx;
        const ny = y + e.dy;
        return nx < 0 || ny < 0 || nx >= course.width || ny >= course.height || course.cells[ny][nx].elevation === 0;
      });
      if (nearWater) {
        const w0 = worldToScreen(x, y, 0, cam, viewW, viewH);
        const w1 = worldToScreen(x + 1, y, 0, cam, viewW, viewH);
        const w2 = worldToScreen(x + 1, y + 1, 0, cam, viewW, viewH);
        const w3 = worldToScreen(x, y + 1, 0, cam, viewW, viewH);
        const wc = worldToScreen(x + 0.5, y + 0.5, 0, cam, viewW, viewH);
        const pulse = 1.07 + Math.sin(time * 2.1 + x * 0.6 + y * 0.5) * 0.05;
        ctx.fillStyle = pal.waterShore;
        ctx.beginPath();
        ctx.moveTo(wc.x + (w0.x - wc.x) * pulse, wc.y + (w0.y - wc.y) * pulse);
        ctx.lineTo(wc.x + (w1.x - wc.x) * pulse, wc.y + (w1.y - wc.y) * pulse);
        ctx.lineTo(wc.x + (w2.x - wc.x) * pulse, wc.y + (w2.y - wc.y) * pulse);
        ctx.lineTo(wc.x + (w3.x - wc.x) * pulse, wc.y + (w3.y - wc.y) * pulse);
        ctx.closePath();
        ctx.fill();
      }

      const cliffMaxH = zTop * zs + 6 * cam.zoom;
      for (const edge of visibleEdges) {
        const nx = x + edge.dx;
        const ny = y + edge.dy;
        const neighborElev =
          nx >= 0 && ny >= 0 && nx < course.width && ny < course.height
            ? course.cells[ny][nx].elevation
            : 0;
        if (neighborElev >= cell.elevation) continue;

        const drop = Math.min(
          cliffMaxH,
          (cell.elevation - neighborElev) * ELEVATION_STEP * zs + (neighborElev === 0 ? 5 * cam.zoom : 1.5),
        );
        const pA = corners[edge.cA];
        const pB = corners[edge.cB];
        const isLeft = edge.sideX < 0;
        ctx.fillStyle =
          cell.type === 'sand'
            ? isLeft
              ? pal.sandCliffLeft
              : pal.sandCliffRight
            : isLeft
              ? pal.cliffLeft
              : pal.cliffRight;

        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
        ctx.lineTo(pB.x, pB.y + drop);
        ctx.lineTo(pA.x, pA.y + drop);
        ctx.closePath();
        ctx.fill();
      }

      const fillCol = this.tileColor(cell.type, cell.elevation, pal);
      ctx.fillStyle = fillCol;
      ctx.strokeStyle = fillCol;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(c0.x, c0.y);
      ctx.lineTo(c1.x, c1.y);
      ctx.lineTo(c2.x, c2.y);
      ctx.lineTo(c3.x, c3.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (cell.type === 'fairway' && (x + y) % 2 === 0) {
        ctx.fillStyle = theme !== 'morning' ? 'rgba(255,255,255,0.035)' : 'rgba(255,255,255,0.08)';
        ctx.fill();
      }

      if (cell.type === 'tee') {
        ctx.strokeStyle = 'rgba(255,255,255,0.38)';
        ctx.lineWidth = Math.max(1, 1.4 * cam.zoom);
        ctx.beginPath();
        ctx.moveTo(pCenter.x + (c0.x - pCenter.x) * 0.65, pCenter.y + (c0.y - pCenter.y) * 0.65);
        ctx.lineTo(pCenter.x + (c1.x - pCenter.x) * 0.65, pCenter.y + (c1.y - pCenter.y) * 0.65);
        ctx.lineTo(pCenter.x + (c2.x - pCenter.x) * 0.65, pCenter.y + (c2.y - pCenter.y) * 0.65);
        ctx.lineTo(pCenter.x + (c3.x - pCenter.x) * 0.65, pCenter.y + (c3.y - pCenter.y) * 0.65);
        ctx.closePath();
        ctx.stroke();
      }

      if (cell.type === 'green') {
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = Math.max(1, 1.3 * cam.zoom);
        ctx.beginPath();
        ctx.ellipse(pCenter.x, pCenter.y, tw * 0.36, th * 0.36, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  private renderMeshTerrain(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    course: Course,
    cam: Camera,
    _theme: ThemeMode,
    time: number,
    pal: Palette,
  ): void {
    const tw = BASE_TILE_W * cam.zoom;
    const th = BASE_TILE_H * cam.zoom;
    const w = course.width;
    const h = course.height;

    // Build smooth heightfield vertex grid (w+1) x (h+1)
    const vz: number[][] = Array.from({ length: h + 1 }, () => new Array<number>(w + 1).fill(0));
    for (let vy = 0; vy <= h; vy++) {
      for (let vx = 0; vx <= w; vx++) {
        let sum = 0;
        let landCount = 0;
        let total = 0;
        for (let dy = -1; dy <= 0; dy++) {
          for (let dx = -1; dx <= 0; dx++) {
            const cx = vx + dx;
            const cy = vy + dy;
            if (cx >= 0 && cy >= 0 && cx < w && cy < h) {
              const e = course.cells[cy][cx].elevation;
              sum += e * ELEVATION_STEP;
              if (e > 0) landCount++;
              total++;
            }
          }
        }
        // Keep coastline vertices sloping cleanly to water level
        vz[vy][vx] = landCount === 0 ? 0 : landCount < total ? (sum / total) * 0.42 : sum / total;
      }
    }

    // Light direction in world space (angled sunlit directional light for crisp low-poly facets)
    const sunX = -0.58;
    const sunY = -0.35;
    const sunZ = 0.74;

    interface Tri {
      v0: Vec3;
      v1: Vec3;
      v2: Vec3;
      depth: number;
      color: string;
      isShore: boolean;
      tileType: TileType;
      cx: number;
      cy: number;
      cz: number;
    }

    const tris: Tri[] = [];

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const z00 = vz[y][x];
        const z10 = vz[y][x + 1];
        const z11 = vz[y + 1][x + 1];
        const z01 = vz[y + 1][x];
        if (z00 === 0 && z10 === 0 && z11 === 0 && z01 === 0) continue;

        const cell = course.cells[y][x];
        const baseHex =
          cell.elevation === 0
            ? pal.sand
            : this.tileColor(cell.type, cell.elevation, pal);

        const p00: Vec3 = { x, y, z: z00 };
        const p10: Vec3 = { x: x + 1, y, z: z10 };
        const p11: Vec3 = { x: x + 1, y: y + 1, z: z11 };
        const p01: Vec3 = { x, y: y + 1, z: z01 };

        const pairs: Array<[Vec3, Vec3, Vec3]> =
          (x + y) % 2 === 0
            ? [
                [p00, p10, p11],
                [p00, p11, p01],
              ]
            : [
                [p00, p10, p01],
                [p10, p11, p01],
              ];

        for (const [a, b, c] of pairs) {
          if (a.z === 0 && b.z === 0 && c.z === 0) continue;
          // 3D normal via cross product
          const ux = b.x - a.x;
          const uy = b.y - a.y;
          const uz = b.z - a.z;
          const vx2 = c.x - a.x;
          const vy2 = c.y - a.y;
          const vz2 = c.z - a.z;
          let nx = uy * vz2 - uz * vy2;
          let ny = uz * vx2 - ux * vz2;
          let nz = ux * vy2 - uy * vx2;
          if (nz < 0) {
            nx = -nx;
            ny = -ny;
            nz = -nz;
          }
          const len = Math.hypot(nx, ny, nz) || 1;
          nx /= len;
          ny /= len;
          nz /= len;

          const ndotl = nx * sunX + ny * sunY + nz * sunZ;
          const slopeSteep = 1 - nz;
          // Steep cliffs shift slightly toward rocky cliff tone, gentle slopes get crisp low-poly facet lighting
          const facetColor =
            slopeSteep > 0.42 && cell.type !== 'sand'
              ? shadeHexColor(pal.cliffLeft, 0.85 + Math.max(0, ndotl) * 0.55)
              : shadeHexColor(baseHex, 0.72 + Math.max(0, ndotl) * 0.46);

          const cx = (a.x + b.x + c.x) / 3;
          const cy = (a.y + b.y + c.y) / 3;
          const cz = (a.z + b.z + c.z) / 3;

          tris.push({
            v0: a,
            v1: b,
            v2: c,
            depth: worldDepth(cx, cy, cam),
            color: facetColor,
            isShore: a.z === 0 || b.z === 0 || c.z === 0,
            tileType: cell.type,
            cx,
            cy,
            cz,
          });
        }
      }
    }

    tris.sort((a, b) => a.depth - b.depth);

    // Subtle animated shoreline foam ring under coast triangles
    ctx.strokeStyle = pal.waterShore;
    ctx.lineWidth = Math.max(1.5, 2.4 * cam.zoom);
    for (const t of tris) {
      if (!t.isShore) continue;
      const pulse = 1 + Math.sin(time * 2.1 + t.cx * 0.7 + t.cy * 0.5) * 0.03;
      const s0 = worldToScreen(t.v0.x, t.v0.y, 0, cam, viewW, viewH);
      const s1 = worldToScreen(t.v1.x, t.v1.y, 0, cam, viewW, viewH);
      const s2 = worldToScreen(t.v2.x, t.v2.y, 0, cam, viewW, viewH);
      if (t.v0.z === 0 && t.v1.z === 0) {
        ctx.beginPath();
        ctx.moveTo(s0.x, s0.y * pulse);
        ctx.lineTo(s1.x, s1.y * pulse);
        ctx.stroke();
      } else if (t.v1.z === 0 && t.v2.z === 0) {
        ctx.beginPath();
        ctx.moveTo(s1.x, s1.y);
        ctx.lineTo(s2.x, s2.y);
        ctx.stroke();
      } else if (t.v2.z === 0 && t.v0.z === 0) {
        ctx.beginPath();
        ctx.moveTo(s2.x, s2.y);
        ctx.lineTo(s0.x, s0.y);
        ctx.stroke();
      }
    }

    for (const t of tris) {
      const s0 = worldToScreen(t.v0.x, t.v0.y, t.v0.z, cam, viewW, viewH);
      const s1 = worldToScreen(t.v1.x, t.v1.y, t.v1.z, cam, viewW, viewH);
      const s2 = worldToScreen(t.v2.x, t.v2.y, t.v2.z, cam, viewW, viewH);

      if (
        Math.max(s0.x, s1.x, s2.x) < -tw ||
        Math.min(s0.x, s1.x, s2.x) > viewW + tw ||
        Math.max(s0.y, s1.y, s2.y) < -th * 3 ||
        Math.min(s0.y, s1.y, s2.y) > viewH + th * 3
      ) {
        continue;
      }

      ctx.fillStyle = t.color;
      ctx.strokeStyle = t.color;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(s0.x, s0.y);
      ctx.lineTo(s1.x, s1.y);
      ctx.lineTo(s2.x, s2.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Draw crisp tee pad & putting green rings on top of mesh
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const cell = course.cells[y][x];
        if (cell.type !== 'green' && cell.type !== 'tee') continue;
        const z = cell.elevation * ELEVATION_STEP;
        const pc = worldToScreen(x + 0.5, y + 0.5, z + 0.02, cam, viewW, viewH);
        if (cell.type === 'green') {
          ctx.strokeStyle = 'rgba(255,255,255,0.34)';
          ctx.lineWidth = Math.max(1, 1.4 * cam.zoom);
          ctx.beginPath();
          ctx.ellipse(pc.x, pc.y, tw * 0.36, th * 0.36, 0, 0, Math.PI * 2);
          ctx.stroke();
        } else if (cell.type === 'tee') {
          ctx.fillStyle = pal.tee;
          ctx.strokeStyle = 'rgba(255,255,255,0.5)';
          ctx.lineWidth = Math.max(1, 1.3 * cam.zoom);
          ctx.beginPath();
          ctx.ellipse(pc.x, pc.y, tw * 0.28, th * 0.28, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    }
  }

  private renderHexTerrain(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    course: Course,
    cam: Camera,
    theme: ThemeMode,
    time: number,
    pal: Palette,
  ): void {
    const tw = BASE_TILE_W * cam.zoom;
    const th = BASE_TILE_H * cam.zoom;
    const zs = BASE_Z_SCALE * cam.zoom;

    const tiles: Array<{ x: number; y: number; depth: number }> = [];
    for (let y = 0; y < course.height; y++) {
      for (let x = 0; x < course.width; x++) {
        if (course.cells[y][x].elevation === 0) continue;
        tiles.push({ x, y, depth: worldDepth(x + 0.5, y + 0.5, cam) });
      }
    }
    tiles.sort((a, b) => a.depth - b.depth);

    const hexR = 0.6;
    for (const { x, y } of tiles) {
      const cell = course.cells[y][x];
      const zTop = cell.elevation * ELEVATION_STEP;
      const cx = x + 0.5;
      const cy = y + 0.5;
      const pc = worldToScreen(cx, cy, zTop, cam, viewW, viewH);

      if (pc.x < -tw * 1.5 || pc.x > viewW + tw * 1.5 || pc.y < -zs * 5 || pc.y > viewH + zs * 5) {
        continue;
      }

      const pts: Vec2[] = [];
      for (let i = 0; i < 6; i++) {
        const ang = (i * Math.PI) / 3 + Math.PI / 6;
        pts.push(
          worldToScreen(cx + Math.cos(ang) * hexR, cy + Math.sin(ang) * hexR, zTop, cam, viewW, viewH),
        );
      }

      const cliffH = zTop * zs + 6 * cam.zoom;

      // Shoreline foam under elevation-1 hexes
      if (cell.elevation === 1) {
        const pw = worldToScreen(cx, cy, 0, cam, viewW, viewH);
        const pulse = 1.12 + Math.sin(time * 2 + x + y) * 0.04;
        ctx.fillStyle = pal.waterShore;
        ctx.beginPath();
        ctx.ellipse(pw.x, pw.y, tw * 0.52 * pulse, th * 0.52 * pulse, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw front-facing hex side walls (edges whose midpoint is below center in screen Y)
      for (let i = 0; i < 6; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % 6];
        const midY = (a.y + b.y) * 0.5;
        if (midY <= pc.y + 0.5) continue;
        const midX = (a.x + b.x) * 0.5;
        const isLeft = midX < pc.x;
        ctx.fillStyle =
          cell.type === 'sand'
            ? isLeft
              ? pal.sandCliffLeft
              : pal.sandCliffRight
            : isLeft
              ? pal.cliffLeft
              : pal.cliffRight;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineTo(b.x, b.y + cliffH);
        ctx.lineTo(a.x, a.y + cliffH);
        ctx.closePath();
        ctx.fill();
      }

      // Hex top face
      const fillCol = this.tileColor(cell.type, cell.elevation, pal);
      ctx.fillStyle = fillCol;
      ctx.strokeStyle = theme !== 'morning' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < 6; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (cell.type === 'green') {
        ctx.strokeStyle = 'rgba(255,255,255,0.32)';
        ctx.lineWidth = Math.max(1, 1.3 * cam.zoom);
        ctx.beginPath();
        ctx.ellipse(pc.x, pc.y, tw * 0.34, th * 0.34, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  private renderContourTerrain(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    course: Course,
    cam: Camera,
    _theme: ThemeMode,
    time: number,
    pal: Palette,
  ): void {
    const tw = BASE_TILE_W * cam.zoom;
    const th = BASE_TILE_H * cam.zoom;
    const zs = BASE_Z_SCALE * cam.zoom;

    // Render smooth organic layered topographic slabs tier-by-tier (elevation 1 -> 4)
    for (let elev = 1; elev <= 4; elev++) {
      const zTop = elev * ELEVATION_STEP;
      const slabDrop = ELEVATION_STEP * zs + (elev === 1 ? 6 * cam.zoom : 2 * cam.zoom);

      // Collect tiles at or above this elevation
      const layerCells: Array<{ x: number; y: number; type: TileType; isTop: boolean }> = [];
      for (let y = 0; y < course.height; y++) {
        for (let x = 0; x < course.width; x++) {
          const c = course.cells[y][x];
          if (c.elevation >= elev) {
            layerCells.push({ x, y, type: c.type, isTop: c.elevation === elev });
          }
        }
      }
      if (layerCells.length === 0) continue;

      // Shoreline foam around tier 1
      if (elev === 1) {
        const pulse = 1.06 + Math.sin(time * 2) * 0.03;
        ctx.fillStyle = pal.waterShore;
        for (const c of layerCells) {
          const pw = worldToScreen(c.x + 0.5, c.y + 0.5, 0, cam, viewW, viewH);
          ctx.beginPath();
          ctx.ellipse(pw.x, pw.y, tw * 0.68 * pulse, th * 0.68 * pulse, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Pass 1: Rounded cliff skirt underneath this contour layer
      for (const c of layerCells) {
        const p = worldToScreen(c.x + 0.5, c.y + 0.5, zTop, cam, viewW, viewH);
        ctx.fillStyle = c.type === 'sand' && c.isTop ? pal.sandCliffRight : pal.cliffRight;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + slabDrop, tw * 0.58, th * 0.58, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(p.x - tw * 0.58, p.y, tw * 1.16, slabDrop);
      }

      // Pass 2: Soft topographic rim highlight
      for (const c of layerCells) {
        const p = worldToScreen(c.x + 0.5, c.y + 0.5, zTop, cam, viewW, viewH);
        ctx.fillStyle = c.type === 'sand' && c.isTop ? pal.sandCliffLeft : pal.cliffLeft;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + 2.5 * cam.zoom, tw * 0.58, th * 0.58, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Pass 3: Smooth organic grass/sand contour top surface
      for (const c of layerCells) {
        const p = worldToScreen(c.x + 0.5, c.y + 0.5, zTop, cam, viewW, viewH);
        ctx.fillStyle = this.tileColor(c.type, elev, pal);
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, tw * 0.58, th * 0.58, 0, 0, Math.PI * 2);
        ctx.fill();

        if (c.isTop && c.type === 'green') {
          ctx.strokeStyle = 'rgba(255,255,255,0.34)';
          ctx.lineWidth = Math.max(1, 1.3 * cam.zoom);
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, tw * 0.36, th * 0.36, 0, 0, Math.PI * 2);
          ctx.stroke();
        } else if (c.isTop && c.type === 'tee') {
          ctx.strokeStyle = 'rgba(255,255,255,0.5)';
          ctx.lineWidth = Math.max(1, 1.3 * cam.zoom);
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, tw * 0.28, th * 0.28, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }
  }

  private tileColor(type: TileType, elevation: number, pal: Palette): string {
    const idx = Math.max(0, Math.min(3, elevation - 1));
    switch (type) {
      case 'fairway':
        return pal.fairway[idx];
      case 'rough':
        return pal.rough[idx];
      case 'green':
        return pal.green;
      case 'sand':
        return pal.sand;
      case 'tee':
        return pal.tee;
      default:
        return pal.fairway[0];
    }
  }

  private drawRock(
    ctx: CanvasRenderingContext2D,
    rock: RockProp,
    cam: Camera,
    viewW: number,
    viewH: number,
    pal: Palette,
  ): void {
    const p = worldToScreen(rock.x, rock.y, rock.z, cam, viewW, viewH);
    const r = rock.radius * BASE_TILE_W * 0.55 * cam.zoom;
    const h = rock.height * BASE_Z_SCALE * cam.zoom;

    ctx.fillStyle = pal.shadow;
    ctx.beginPath();
    ctx.ellipse(p.x + 2 * cam.zoom, p.y + 2 * cam.zoom, r * 1.15, r * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = pal.rockDark;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - h * 0.35, r, h * 0.75, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = pal.rockLight;
    ctx.beginPath();
    ctx.ellipse(p.x - r * 0.18, p.y - h * 0.55, r * 0.72, h * 0.48, -0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawTree(
    ctx: CanvasRenderingContext2D,
    tree: TreeProp,
    wind: WindState,
    time: number,
    cam: Camera,
    viewW: number,
    viewH: number,
    pal: Palette,
  ): void {
    const base = worldToScreen(tree.x, tree.y, tree.z, cam, viewW, viewH);
    const zScale = BASE_Z_SCALE * cam.zoom;
    const h = tree.height * zScale;
    const r = tree.canopyRadius * BASE_TILE_W * 0.52 * cam.zoom;

    const sw = worldVecToScreenVec(wind.vx, wind.vy, cam.yaw);
    const swayAmt = (0.35 + Math.sin(time * 2.4 + tree.swayPhase) * 0.25) * Math.min(2.2, wind.mph * 0.14);
    const swayX = Math.max(-7, Math.min(7, sw.x * 0.035 * swayAmt)) * cam.zoom;

    ctx.fillStyle = pal.shadow;
    ctx.beginPath();
    ctx.ellipse(base.x + 4 * cam.zoom, base.y + 2 * cam.zoom, r * 0.95, r * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();

    if (tree.kind === 'bush') {
      ctx.fillStyle = pal.birchDark;
      ctx.beginPath();
      ctx.arc(base.x + swayX * 0.3, base.y - h * 0.4, r * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = pal.birchLight;
      ctx.beginPath();
      ctx.arc(base.x - r * 0.18 + swayX * 0.3, base.y - h * 0.52, r * 0.62, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    const trunkW = Math.max(2.5, 4.2 * cam.zoom);
    ctx.fillStyle = tree.kind === 'birch' ? pal.birchTrunk : pal.trunk;
    ctx.fillRect(base.x - trunkW * 0.5, base.y - h * 0.42, trunkW, h * 0.44);

    if (tree.kind === 'pine') {
      const tiers = [
        { yOff: 0.32, w: 1.0, hFrac: 0.36 },
        { yOff: 0.54, w: 0.8, hFrac: 0.34 },
        { yOff: 0.74, w: 0.56, hFrac: 0.3 },
      ];
      for (let i = 0; i < tiers.length; i++) {
        const t = tiers[i];
        const tierSway = swayX * ((i + 1) / 3);
        const yBot = base.y - h * t.yOff;
        const yTop = yBot - h * t.hFrac;
        const w = r * t.w;

        ctx.fillStyle = pal.pineLight;
        ctx.beginPath();
        ctx.moveTo(base.x + tierSway, yTop);
        ctx.lineTo(base.x - w + tierSway * 0.5, yBot);
        ctx.lineTo(base.x + tierSway * 0.5, yBot + w * 0.24);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = pal.pineDark;
        ctx.beginPath();
        ctx.moveTo(base.x + tierSway, yTop);
        ctx.lineTo(base.x + w + tierSway * 0.5, yBot);
        ctx.lineTo(base.x + tierSway * 0.5, yBot + w * 0.24);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      const cy = base.y - h * 0.68;
      ctx.fillStyle = pal.birchDark;
      ctx.beginPath();
      ctx.arc(base.x + swayX * 0.7 + r * 0.14, cy + r * 0.1, r * 0.86, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = pal.birchLight;
      ctx.beginPath();
      ctx.arc(base.x + swayX * 0.7 - r * 0.14, cy - r * 0.08, r * 0.78, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawBasket(
    ctx: CanvasRenderingContext2D,
    basket: Basket,
    time: number,
    cam: Camera,
    viewW: number,
    viewH: number,
    pal: Palette,
    theme: ThemeMode,
  ): void {
    const base = worldToScreen(basket.x, basket.y, basket.z, cam, viewW, viewH);
    const z = cam.zoom;
    const poleH = 26 * z;
    const swing = basket.chainSwing * 6 * z;

    if (!basket.sunk) {
      const pulse = 0.85 + 0.15 * Math.sin(time * 3 + basket.id);
      ctx.strokeStyle = basket.color;
      ctx.globalAlpha = theme !== 'morning' ? 0.55 * pulse : 0.45 * pulse;
      ctx.lineWidth = 2 * z;
      ctx.beginPath();
      ctx.ellipse(base.x, base.y, 13 * z * pulse, 6.5 * z * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.fillStyle = pal.shadow;
    ctx.beginPath();
    ctx.ellipse(base.x + 3 * z, base.y + 1.5 * z, 9 * z, 4.5 * z, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#cfd8e3';
    ctx.lineWidth = Math.max(1.8, 2.4 * z);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(base.x, base.y - poleH);
    ctx.stroke();

    const trayY = base.y - poleH * 0.48;
    ctx.fillStyle = basket.sunk ? '#6e7f91' : '#e2e8f0';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = Math.max(1, 1.3 * z);
    ctx.beginPath();
    ctx.ellipse(base.x, trayY, 8.5 * z, 4.2 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const topY = base.y - poleH * 0.92;
    ctx.strokeStyle = basket.sunk ? 'rgba(200,210,220,0.45)' : '#f1f5f9';
    ctx.lineWidth = Math.max(0.8, 1.1 * z);
    const chainOffsets = [-5.5, -2.8, 0, 2.8, 5.5];
    for (const off of chainOffsets) {
      ctx.beginPath();
      ctx.moveTo(base.x + off * z, topY);
      ctx.quadraticCurveTo(
        base.x + off * 0.55 * z + swing,
        (topY + trayY) * 0.5,
        base.x + off * 0.35 * z,
        trayY,
      );
      ctx.stroke();
    }

    ctx.fillStyle = basket.sunk ? '#5c6b7a' : basket.color;
    ctx.beginPath();
    ctx.ellipse(base.x, topY, 9.2 * z, 4.2 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = Math.max(0.8, 1.1 * z);
    ctx.stroke();

    const badgeY = topY - 13 * z + Math.sin(time * 2.5 + basket.id) * 1.5 * z;
    ctx.fillStyle = basket.sunk ? 'rgba(30, 41, 59, 0.72)' : basket.color;
    ctx.beginPath();
    ctx.arc(base.x, badgeY, 7.2 * z, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${Math.max(8, Math.round(9.5 * z))}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(basket.sunk ? '✓' : String(basket.id + 1), base.x, badgeY + 0.5 * z);
  }

  private drawRestingDisc(
    ctx: CanvasRenderingContext2D,
    lie: Vec3,
    color: string,
    time: number,
    cam: Camera,
    viewW: number,
    viewH: number,
    pal: Palette,
    aim: AimState,
  ): void {
    const pGround = worldToScreen(lie.x, lie.y, lie.z + 0.02, cam, viewW, viewH);
    const p = worldToScreen(lie.x, lie.y, lie.z + THROW_RELEASE_HEIGHT, cam, viewW, viewH);
    const z = cam.zoom;

    // Ground lie shadow + subtle vertical stem showing standing release height
    ctx.fillStyle = pal.shadow;
    ctx.beginPath();
    ctx.ellipse(pGround.x, pGround.y, 7 * z, 3.6 * z, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = Math.max(1, 1.3 * z);
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(pGround.x, pGround.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.restore();

    // Visible interactive grab halo around the standing-height disc
    const grabR = 34;
    const pulse = 0.94 + 0.06 * Math.sin(time * 3.2);
    ctx.save();
    ctx.fillStyle = color;
    ctx.globalAlpha = aim.dragging ? 0.2 : 0.1;
    ctx.beginPath();
    ctx.arc(p.x, p.y, grabR * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = aim.dragging ? pal.aimDot : color;
    ctx.globalAlpha = aim.dragging ? 0.9 : 0.68;
    ctx.lineWidth = aim.dragging ? 2.2 : 1.6;
    ctx.setLineDash(aim.dragging ? [] : [5, 5]);
    ctx.lineDashOffset = -time * 12;
    ctx.beginPath();
    ctx.arc(p.x, p.y, grabR * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Slingshot pull tether when actively aiming
    if (aim.dragging && aim.power > 0.02) {
      ctx.save();
      ctx.strokeStyle = pal.aimDot;
      ctx.globalAlpha = 0.7;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(aim.pullScreenX, aim.pullScreenY);
      ctx.stroke();

      ctx.fillStyle = pal.aimDot;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.arc(aim.pullScreenX, aim.pullScreenY, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Disc body at standing release height
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 7.2 * z, 3.8 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.72)';
    ctx.lineWidth = Math.max(1, 1.3 * z);
    ctx.stroke();
  }

  private drawActiveDisc(
    ctx: CanvasRenderingContext2D,
    d: ActiveDisc,
    course: Course,
    cam: Camera,
    viewW: number,
    viewH: number,
    pal: Palette,
  ): void {
    const z = cam.zoom;

    if (d.trail.length > 1) {
      ctx.lineCap = 'round';
      for (let i = 1; i < d.trail.length; i++) {
        const t = i / d.trail.length;
        const a = worldToScreen(d.trail[i - 1].x, d.trail[i - 1].y, d.trail[i - 1].z, cam, viewW, viewH);
        const b = worldToScreen(d.trail[i].x, d.trail[i].y, d.trail[i].z, cam, viewW, viewH);
        ctx.strokeStyle = d.disc.color;
        ctx.globalAlpha = t * 0.65;
        ctx.lineWidth = Math.max(1.2, (1.5 + t * 3.8) * z);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    const gz = getTerrainHeightAt(course, d.pos.x, d.pos.y);
    const alt = Math.max(0, d.pos.z - gz);
    const shadowScale = Math.max(0.45, 1 - alt * 0.14);
    const pShadow = worldToScreen(d.pos.x, d.pos.y, gz + 0.02, cam, viewW, viewH);
    ctx.fillStyle = pal.shadow;
    ctx.beginPath();
    ctx.ellipse(pShadow.x, pShadow.y, 7.5 * z * shadowScale, 3.8 * z * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    const p = worldToScreen(d.pos.x, d.pos.y, d.pos.z, cam, viewW, viewH);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.max(-0.55, Math.min(0.55, d.bank * 0.65)));

    ctx.fillStyle = d.disc.rimColor;
    ctx.beginPath();
    ctx.ellipse(0, 1.4 * z, 7.6 * z, 3.9 * z, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = d.disc.color;
    ctx.beginPath();
    ctx.ellipse(0, 0, 7.6 * z, 3.7 * z, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.ellipse(-2 * z, -0.8 * z, 3 * z, 1.2 * z, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawAimPreview(
    ctx: CanvasRenderingContext2D,
    course: Course,
    cam: Camera,
    viewW: number,
    viewH: number,
    pal: Palette,
    aim: AimState,
    discColor: string,
  ): void {
    const z = cam.zoom;
    const pts = aim.previewPoints;

    for (let i = 1; i < pts.length; i++) {
      const pt = pts[i];
      const gz = getTerrainHeightAt(course, pt.x, pt.y);
      const sg = worldToScreen(pt.x, pt.y, gz + 0.03, cam, viewW, viewH);
      const fade = 1 - i / pts.length;
      ctx.fillStyle = pal.aimGround;
      ctx.globalAlpha = fade * 0.75;
      ctx.beginPath();
      ctx.arc(sg.x, sg.y, Math.max(1.5, 2.2 * z), 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 1; i < pts.length; i++) {
      const pt = pts[i];
      const sp = worldToScreen(pt.x, pt.y, pt.z, cam, viewW, viewH);
      const fade = 1 - (i / pts.length) * 0.78;
      ctx.fillStyle = i === pts.length - 1 ? discColor : pal.aimDot;
      ctx.globalAlpha = fade;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, Math.max(2, (3.2 - (i / pts.length) * 1.1) * z), 0, Math.PI * 2);
      ctx.fill();
    }

    const end = pts[pts.length - 1];
    const endG = getTerrainHeightAt(course, end.x, end.y);
    const ep = worldToScreen(end.x, end.y, endG + 0.04, cam, viewW, viewH);
    ctx.globalAlpha = 0.8;
    ctx.strokeStyle = pal.aimDot;
    ctx.lineWidth = 1.8 * z;
    ctx.beginPath();
    ctx.ellipse(ep.x, ep.y, 10 * z, 5 * z, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  private drawParticles(
    ctx: CanvasRenderingContext2D,
    particles: Particle[],
    cam: Camera,
    viewW: number,
    viewH: number,
  ): void {
    const z = cam.zoom;
    for (const pt of particles) {
      const alpha = Math.max(0, 1 - pt.life / pt.maxLife);
      const sp = worldToScreen(pt.x, pt.y, pt.z, cam, viewW, viewH);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, pt.size * z * (0.5 + 0.5 * alpha), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawWindRibbons(
    ctx: CanvasRenderingContext2D,
    wind: WindState,
    cam: Camera,
    viewW: number,
    viewH: number,
    pal: Palette,
  ): void {
    if (wind.mph < 1) return;
    const dirX = Math.cos(wind.angle);
    const dirY = Math.sin(wind.angle);
    const perpX = -dirY;
    const perpY = dirX;

    ctx.strokeStyle = pal.windRibbon;
    ctx.lineWidth = Math.max(1.1, 1.6 * cam.zoom);
    ctx.lineCap = 'round';

    for (const r of this.windRibbons) {
      const p0 = worldToScreen(r.x, r.y, r.z, cam, viewW, viewH);
      if (p0.x < -80 || p0.x > viewW + 80 || p0.y < -80 || p0.y > viewH + 80) continue;

      const wave = Math.sin(r.phase) * 0.16;
      const mid = worldToScreen(
        r.x + dirX * r.length * 0.5 + perpX * wave,
        r.y + dirY * r.length * 0.5 + perpY * wave,
        r.z + 0.08,
        cam,
        viewW,
        viewH,
      );
      const p1 = worldToScreen(
        r.x + dirX * r.length,
        r.y + dirY * r.length,
        r.z,
        cam,
        viewW,
        viewH,
      );

      ctx.globalAlpha = r.alpha * Math.min(1, wind.mph / 8);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.quadraticCurveTo(mid.x, mid.y, p1.x, p1.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

export function drawWindCompass(
  canvas: HTMLCanvasElement,
  wind: WindState,
  theme: ThemeMode,
  camYaw: number,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const cx = w * 0.5;
  const cy = h * 0.5;
  const r = w * 0.42;

  ctx.clearRect(0, 0, w, h);

  const isDark = theme !== 'morning';
  ctx.strokeStyle = isDark ? 'rgba(205, 225, 255, 0.25)' : 'rgba(25, 45, 65, 0.2)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  const sv = worldVecToScreenVec(Math.cos(wind.angle), Math.sin(wind.angle), camYaw);
  const ang = Math.atan2(sv.y, sv.x);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(ang);

  ctx.strokeStyle = isDark ? '#7fd4ff' : '#1b7a9e';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-r * 0.55, 0);
  ctx.lineTo(r * 0.58, 0);
  ctx.stroke();

  ctx.fillStyle = isDark ? '#7fd4ff' : '#1b7a9e';
  ctx.beginPath();
  ctx.moveTo(r * 0.72, 0);
  ctx.lineTo(r * 0.22, -4.8);
  ctx.lineTo(r * 0.22, 4.8);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}
