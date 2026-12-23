import { ELEVATION_STEP, getTerrainHeightAt } from './courseGen';
import {
  ActiveDisc,
  Basket,
  Course,
  Particle,
  RockProp,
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
  targetX: number;
  targetY: number;
  targetZoom: number;
}

export interface AimState {
  dragging: boolean;
  aimAngle: number;
  power: number;
  previewPoints: Vec3[];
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
  return {
    x: viewW * 0.5 + (dx - dy) * (tw * 0.5),
    y: viewH * 0.52 + (dx + dy) * (th * 0.5) - wz * zs,
  };
}

/**
 * Converts a screen drag vector (dx, dy) into a world XY direction angle (radians).
 */
export function screenVecToWorldAngle(sdx: number, sdy: number): number {
  // Inverse of: sx = (wx - wy) * tw/2, sy = (wx + wy) * th/2
  const a = sdx / (BASE_TILE_W * 0.5);
  const b = sdy / (BASE_TILE_H * 0.5);
  const wx = (a + b) * 0.5;
  const wy = (b - a) * 0.5;
  return Math.atan2(wy, wx);
}

/**
 * Converts a world XY vector into screen XY direction (for wind compass alignment).
 */
export function worldVecToScreenVec(wx: number, wy: number): Vec2 {
  return {
    x: (wx - wy) * (BASE_TILE_W * 0.5),
    y: (wx + wy) * (BASE_TILE_H * 0.5),
  };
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
    time: number,
    lie: Vec3,
    activeDisc: ActiveDisc | null,
    aim: AimState,
    particles: Particle[],
    selectedDiscColor: string,
  ): void {
    const pal = PALETTES[theme];
    const tw = BASE_TILE_W * cam.zoom;
    const th = BASE_TILE_H * cam.zoom;
    const zs = BASE_Z_SCALE * cam.zoom;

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

    // 2. Render isometric terrain tiles back-to-front
    for (let y = 0; y < course.height; y++) {
      for (let x = 0; x < course.width; x++) {
        const cell = course.cells[y][x];
        if (cell.elevation === 0) continue;

        const zTop = cell.elevation * ELEVATION_STEP;
        const pTop = worldToScreen(x + 0.5, y + 0.5, zTop, cam, viewW, viewH);

        // Frustum cull
        if (
          pTop.x < -tw * 1.5 ||
          pTop.x > viewW + tw * 1.5 ||
          pTop.y < -zs * 5 ||
          pTop.y > viewH + zs * 5
        ) {
          continue;
        }

        const halfW = tw * 0.5 + 0.45;
        const halfH = th * 0.5 + 0.45;
        const cliffH = zTop * zs + 6 * cam.zoom;

        // Shoreline ripple if adjacent to water
        const nearWater =
          y + 1 >= course.height ||
          x + 1 >= course.width ||
          course.cells[y + 1][x].elevation === 0 ||
          course.cells[y][x + 1].elevation === 0;
        if (nearWater) {
          const pWater = worldToScreen(x + 0.5, y + 0.5, 0, cam, viewW, viewH);
          const pulse = 1 + Math.sin(time * 2.1 + x * 0.6 + y * 0.5) * 0.05;
          ctx.fillStyle = pal.waterShore;
          ctx.beginPath();
          ctx.moveTo(pWater.x, pWater.y - halfH * 1.08 * pulse);
          ctx.lineTo(pWater.x + halfW * 1.08 * pulse, pWater.y);
          ctx.lineTo(pWater.x, pWater.y + halfH * 1.08 * pulse);
          ctx.lineTo(pWater.x - halfW * 1.08 * pulse, pWater.y);
          ctx.closePath();
          ctx.fill();
        }

        // Left cliff face (facing +y)
        const southElev = y + 1 < course.height ? course.cells[y + 1][x].elevation : 0;
        if (southElev < cell.elevation) {
          const drop = (cell.elevation - southElev) * ELEVATION_STEP * zs + (southElev === 0 ? 5 * cam.zoom : 1);
          ctx.fillStyle = cell.type === 'sand' ? pal.sandCliffLeft : pal.cliffLeft;
          ctx.beginPath();
          ctx.moveTo(pTop.x - halfW, pTop.y);
          ctx.lineTo(pTop.x, pTop.y + halfH);
          ctx.lineTo(pTop.x, pTop.y + halfH + Math.min(cliffH, drop));
          ctx.lineTo(pTop.x - halfW, pTop.y + Math.min(cliffH, drop));
          ctx.closePath();
          ctx.fill();
        }

        // Right cliff face (facing +x)
        const eastElev = x + 1 < course.width ? course.cells[y][x + 1].elevation : 0;
        if (eastElev < cell.elevation) {
          const drop = (cell.elevation - eastElev) * ELEVATION_STEP * zs + (eastElev === 0 ? 5 * cam.zoom : 1);
          ctx.fillStyle = cell.type === 'sand' ? pal.sandCliffRight : pal.cliffRight;
          ctx.beginPath();
          ctx.moveTo(pTop.x + halfW, pTop.y);
          ctx.lineTo(pTop.x, pTop.y + halfH);
          ctx.lineTo(pTop.x, pTop.y + halfH + Math.min(cliffH, drop));
          ctx.lineTo(pTop.x + halfW, pTop.y + Math.min(cliffH, drop));
          ctx.closePath();
          ctx.fill();
        }

        // Top diamond face
        ctx.fillStyle = this.tileColor(cell.type, cell.elevation, pal);
        ctx.beginPath();
        ctx.moveTo(pTop.x, pTop.y - halfH);
        ctx.lineTo(pTop.x + halfW, pTop.y);
        ctx.lineTo(pTop.x, pTop.y + halfH);
        ctx.lineTo(pTop.x - halfW, pTop.y);
        ctx.closePath();
        ctx.fill();

        // Subtle checkerboard mowing texture on fairways
        if (cell.type === 'fairway' && (x + y) % 2 === 0) {
          ctx.fillStyle = theme === 'dusk' ? 'rgba(255,255,255,0.035)' : 'rgba(255,255,255,0.08)';
          ctx.fill();
        }

        // Tee pad wooden plank detail
        if (cell.type === 'tee') {
          ctx.strokeStyle = 'rgba(255,255,255,0.35)';
          ctx.lineWidth = Math.max(1, 1.4 * cam.zoom);
          ctx.beginPath();
          ctx.moveTo(pTop.x, pTop.y - halfH * 0.65);
          ctx.lineTo(pTop.x + halfW * 0.65, pTop.y);
          ctx.lineTo(pTop.x, pTop.y + halfH * 0.65);
          ctx.lineTo(pTop.x - halfW * 0.65, pTop.y);
          ctx.closePath();
          ctx.stroke();
        }

        // Putting green circle ring
        if (cell.type === 'green') {
          ctx.strokeStyle = 'rgba(255,255,255,0.28)';
          ctx.lineWidth = Math.max(1, 1.3 * cam.zoom);
          ctx.beginPath();
          ctx.ellipse(pTop.x, pTop.y, tw * 0.36, th * 0.36, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }

    // 3. Draw aim preview arc under/over props
    if (aim.dragging && aim.previewPoints.length > 1) {
      this.drawAimPreview(ctx, course, cam, viewW, viewH, pal, aim, selectedDiscColor);
    }

    // 4. Depth-sorted 3D entities (trees, rocks, baskets, resting/flying disc)
    type DrawItem = { depth: number; draw: () => void };
    const items: DrawItem[] = [];

    for (const rock of course.rocks) {
      items.push({
        depth: rock.x + rock.y,
        draw: () => this.drawRock(ctx, rock, cam, viewW, viewH, pal),
      });
    }

    for (const tree of course.trees) {
      items.push({
        depth: tree.x + tree.y,
        draw: () => this.drawTree(ctx, tree, course.wind, time, cam, viewW, viewH, pal),
      });
    }

    for (const basket of course.baskets) {
      items.push({
        depth: basket.x + basket.y,
        draw: () => this.drawBasket(ctx, basket, time, cam, viewW, viewH, pal, theme),
      });
    }

    if (activeDisc) {
      items.push({
        depth: activeDisc.pos.x + activeDisc.pos.y + 0.05,
        draw: () => this.drawActiveDisc(ctx, activeDisc, course, cam, viewW, viewH, pal),
      });
    } else {
      // Resting disc at current lie
      items.push({
        depth: lie.x + lie.y + 0.05,
        draw: () => this.drawRestingDisc(ctx, lie, selectedDiscColor, time, cam, viewW, viewH, pal),
      });
    }

    items.sort((a, b) => a.depth - b.depth);
    for (const it of items) {
      it.draw();
    }

    // 5. Particles (leaves, splashes, chain sparkles)
    this.drawParticles(ctx, particles, cam, viewW, viewH);

    // 6. Floating wind ribbons across the island
    this.drawWindRibbons(ctx, course.wind, cam, viewW, viewH, pal);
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

    // Gentle wind sway in screen wind direction
    const sw = worldVecToScreenVec(wind.vx, wind.vy);
    const swayAmt = (0.35 + Math.sin(time * 2.4 + tree.swayPhase) * 0.25) * Math.min(2.2, wind.mph * 0.14);
    const swayX = Math.max(-7, Math.min(7, sw.x * 0.035 * swayAmt)) * cam.zoom;

    // Ground shadow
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

    // Trunk
    const trunkW = Math.max(2.5, 4.2 * cam.zoom);
    ctx.fillStyle = tree.kind === 'birch' ? pal.birchTrunk : pal.trunk;
    ctx.fillRect(base.x - trunkW * 0.5, base.y - h * 0.42, trunkW, h * 0.44);

    if (tree.kind === 'pine') {
      // 3 crisp isometric pine tiers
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

        // Left sunlit half
        ctx.fillStyle = pal.pineLight;
        ctx.beginPath();
        ctx.moveTo(base.x + tierSway, yTop);
        ctx.lineTo(base.x - w + tierSway * 0.5, yBot);
        ctx.lineTo(base.x + tierSway * 0.5, yBot + w * 0.24);
        ctx.closePath();
        ctx.fill();

        // Right shaded half
        ctx.fillStyle = pal.pineDark;
        ctx.beginPath();
        ctx.moveTo(base.x + tierSway, yTop);
        ctx.lineTo(base.x + w + tierSway * 0.5, yBot);
        ctx.lineTo(base.x + tierSway * 0.5, yBot + w * 0.24);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      // Birch / cozy round tree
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

    // Subtle glowing ring on ground for unsunk baskets
    if (!basket.sunk) {
      const pulse = 0.85 + 0.15 * Math.sin(time * 3 + basket.id);
      ctx.strokeStyle = basket.color;
      ctx.globalAlpha = theme === 'dusk' ? 0.55 * pulse : 0.45 * pulse;
      ctx.lineWidth = 2 * z;
      ctx.beginPath();
      ctx.ellipse(base.x, base.y, 13 * z * pulse, 6.5 * z * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Shadow
    ctx.fillStyle = pal.shadow;
    ctx.beginPath();
    ctx.ellipse(base.x + 3 * z, base.y + 1.5 * z, 9 * z, 4.5 * z, 0, 0, Math.PI * 2);
    ctx.fill();

    // Center steel pole
    ctx.strokeStyle = '#cfd8e3';
    ctx.lineWidth = Math.max(1.8, 2.4 * z);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(base.x, base.y - poleH);
    ctx.stroke();

    // Lower catching tray
    const trayY = base.y - poleH * 0.48;
    ctx.fillStyle = basket.sunk ? '#6e7f91' : '#e2e8f0';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = Math.max(1, 1.3 * z);
    ctx.beginPath();
    ctx.ellipse(base.x, trayY, 8.5 * z, 4.2 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Hanging metallic chains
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

    // Color-coded top band
    ctx.fillStyle = basket.sunk ? '#5c6b7a' : basket.color;
    ctx.beginPath();
    ctx.ellipse(base.x, topY, 9.2 * z, 4.2 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = Math.max(0.8, 1.1 * z);
    ctx.stroke();

    // Floating crisp marker pill above basket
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
  ): void {
    const p = worldToScreen(lie.x, lie.y, lie.z + 0.08, cam, viewW, viewH);
    const z = cam.zoom;

    // Gentle beacon ring so player always spots their lie immediately
    const pulse = 0.8 + 0.2 * Math.sin(time * 4);
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.5 * pulse;
    ctx.lineWidth = 1.8 * z;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 1 * z, 11 * z * pulse, 5.5 * z * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Shadow
    ctx.fillStyle = pal.shadow;
    ctx.beginPath();
    ctx.ellipse(p.x + 1.5 * z, p.y + 2 * z, 7.2 * z, 3.8 * z, 0, 0, Math.PI * 2);
    ctx.fill();

    // Disc body
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 7.2 * z, 3.8 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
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

    // Ribbon trail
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

    // Ground shadow directly beneath disc
    const gz = getTerrainHeightAt(course, d.pos.x, d.pos.y);
    const alt = Math.max(0, d.pos.z - gz);
    const shadowScale = Math.max(0.45, 1 - alt * 0.14);
    const pShadow = worldToScreen(d.pos.x, d.pos.y, gz + 0.02, cam, viewW, viewH);
    ctx.fillStyle = pal.shadow;
    ctx.beginPath();
    ctx.ellipse(pShadow.x, pShadow.y, 7.5 * z * shadowScale, 3.8 * z * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Flying disc tilted by its aerodynamic bank angle!
    const p = worldToScreen(d.pos.x, d.pos.y, d.pos.z, cam, viewW, viewH);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.max(-0.55, Math.min(0.55, d.bank * 0.65)));

    // Rim underside
    ctx.fillStyle = d.disc.rimColor;
    ctx.beginPath();
    ctx.ellipse(0, 1.4 * z, 7.6 * z, 3.9 * z, 0, 0, Math.PI * 2);
    ctx.fill();

    // Flight plate top
    ctx.fillStyle = d.disc.color;
    ctx.beginPath();
    ctx.ellipse(0, 0, 7.6 * z, 3.7 * z, 0, 0, Math.PI * 2);
    ctx.fill();

    // Specular highlight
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

    // Ground shadow dotted line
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

    // 3D arc dots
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

    // Landing target ring (natural no-wind landing zone)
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

export function drawWindCompass(canvas: HTMLCanvasElement, wind: WindState, theme: ThemeMode): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const cx = w * 0.5;
  const cy = h * 0.5;
  const r = w * 0.42;

  ctx.clearRect(0, 0, w, h);

  // Outer dial
  ctx.strokeStyle = theme === 'dusk' ? 'rgba(205, 225, 255, 0.25)' : 'rgba(25, 45, 65, 0.2)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  // Screen-aligned wind vector so arrow matches isometric wind ribbons 1:1
  const sv = worldVecToScreenVec(Math.cos(wind.angle), Math.sin(wind.angle));
  const ang = Math.atan2(sv.y, sv.x);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(ang);

  // Arrow shaft
  ctx.strokeStyle = theme === 'dusk' ? '#7fd4ff' : '#1b7a9e';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-r * 0.55, 0);
  ctx.lineTo(r * 0.58, 0);
  ctx.stroke();

  // Arrow head
  ctx.fillStyle = theme === 'dusk' ? '#7fd4ff' : '#1b7a9e';
  ctx.beginPath();
  ctx.moveTo(r * 0.72, 0);
  ctx.lineTo(r * 0.22, -4.8);
  ctx.lineTo(r * 0.22, 4.8);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}
