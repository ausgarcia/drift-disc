import {
  CAMPAIGN_LEVELS,
  LEVEL_BY_ID,
  LevelDef,
  ZONES,
  ZoneId,
  getFogPeekLevelIds,
  getUnlockedLevelIds,
} from './levels';
import { buildWorldMapMesh, renderWorldMapMesh } from './mapBackground';

export interface LevelSelectController {
  open: (focusLevelId?: string, canResume?: boolean) => void;
  close: () => void;
  isOpen: () => boolean;
  refresh: (bestMap: Record<string, number>) => void;
  setView: (panX: number, panY: number, zoom: number) => void;
}

interface FogPuff {
  x: number;
  y: number;
  r: number;
  phase: number;
  speed: number;
  alpha: number;
}

export function createLevelSelect(
  overlayEl: HTMLElement,
  canvas: HTMLCanvasElement,
  cardEl: HTMLElement,
  onPlayLevel: (level: LevelDef) => void,
  onClose: () => void,
): LevelSelectController {
  const ctx = canvas.getContext('2d')!;
  const worldMesh = buildWorldMapMesh();
  let openState = false;
  let bestMap: Record<string, number> = {};
  let selectedId: string | null = 'park-1';

  let panX = 0;
  let panY = -40;
  let targetPanX = 0;
  let targetPanY = -40;
  let zoom = 1.0;
  let targetZoom = 1.0;

  let dragging = false;
  let dragMoved = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let lastDragX = 0;
  let lastDragY = 0;

  const activePointers = new Map<number, { x: number; y: number }>();
  let lastPinchDist = 0;

  // Decorative background stars & drifting fog puffs in world space
  const stars: Array<{ x: number; y: number; r: number; phase: number }> = [];
  for (let i = 0; i < 160; i++) {
    const s1 = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    const s2 = Math.sin(i * 269.5 + 183.3) * 43758.5453;
    const rx = (s1 - Math.floor(s1)) * 2 - 1;
    const ry = (s2 - Math.floor(s2)) * 2 - 1;
    stars.push({
      x: rx * 1150,
      y: ry * 950 + 80,
      r: 0.9 + ((i * 17) % 10) * 0.16,
      phase: i * 0.7,
    });
  }

  const fogPuffs: FogPuff[] = [];
  for (let gx = -1020; gx <= 1020; gx += 105) {
    for (let gy = -620; gy <= 900; gy += 105) {
      const h = Math.sin(gx * 0.031 + gy * 0.057) * 43758.5453;
      const frac = h - Math.floor(h);
      fogPuffs.push({
        x: gx + (frac - 0.5) * 48,
        y: gy + (((frac * 13.7) % 1) - 0.5) * 48,
        r: 125 + frac * 55,
        phase: frac * Math.PI * 2,
        speed: 0.32 + frac * 0.3,
        alpha: 0.92 + frac * 0.08,
      });
    }
  }

  function resizeCanvas(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = overlayEl.clientWidth || window.innerWidth;
    const h = overlayEl.clientHeight || window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function worldToMapScreen(wx: number, wy: number, w: number, h: number): { x: number; y: number } {
    return {
      x: w * 0.5 + (wx - panX) * zoom,
      y: h * 0.5 + (wy - panY) * zoom,
    };
  }

  function screenToMapWorld(sx: number, sy: number, w: number, h: number): { x: number; y: number } {
    return {
      x: (sx - w * 0.5) / zoom + panX,
      y: (sy - h * 0.5) / zoom + panY,
    };
  }

  function updateCard(): void {
    const completed = new Set(Object.keys(bestMap));
    const unlocked = getUnlockedLevelIds(completed);
    const lvl = selectedId && unlocked.has(selectedId) ? LEVEL_BY_ID[selectedId] : null;
    if (!lvl) {
      cardEl.classList.add('hidden');
      return;
    }
    const zone = ZONES[lvl.zone];
    const best = bestMap[lvl.id];
    const windText = lvl.windMph === 0 ? 'Calm (0 mph)' : `${lvl.windMph} mph`;
    const badgeHtml = lvl.gatewayTag
      ? `<span class="ls-gateway-tag" style="border-color:${zone.color};color:${zone.color}">${lvl.gatewayTag}</span>`
      : '';
    const bestHtml =
      best !== undefined
        ? `<span class="ls-stat-pill ls-stat-cleared">Best ${best}/${lvl.strokeLimit}</span>`
        : `<span class="ls-stat-pill">Limit ${lvl.strokeLimit} throws</span>`;

    cardEl.innerHTML = `
      <div class="ls-card-top">
        <div>
          <div class="ls-zone-eyebrow" style="color:${zone.color}">${zone.name} · Level ${lvl.index}</div>
          <div class="ls-level-title">${lvl.name}</div>
        </div>
        ${badgeHtml}
      </div>
      <div class="ls-card-stats">
        <span class="ls-stat-pill">${lvl.basketCount} Baskets</span>
        ${bestHtml}
        <span class="ls-stat-pill">Wind: ${windText}</span>
      </div>
      <div class="ls-card-actions">
        <button class="primary-btn ls-play-btn" id="ls-btn-play" style="background:${zone.color};color:#09131c">Play Level</button>
      </div>
    `;
    cardEl.classList.remove('hidden');

    const btnPlay = cardEl.querySelector('#ls-btn-play');
    btnPlay?.addEventListener('click', () => {
      close();
      onPlayLevel(lvl);
    });
  }

  function drawZoneBackdrop(
    zoneId: ZoneId,
    cx: number,
    cy: number,
    radius: number,
    w: number,
    h: number,
    timeSec: number,
  ): void {
    const z = ZONES[zoneId];
    const p = worldToMapScreen(cx, cy, w, h);
    const sr = radius * zoom;

    const grad = ctx.createRadialGradient(p.x, p.y, sr * 0.05, p.x, p.y, sr);
    grad.addColorStop(0, z.bgTint);
    grad.addColorStop(0.65, z.bgTint.replace('0.24', '0.1').replace('0.22', '0.09'));
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.x, p.y, sr, 0, Math.PI * 2);
    ctx.fill();

    // Subtle zone-specific topographic motifs
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.strokeStyle = z.color;
    ctx.lineWidth = Math.max(1, 1.3 * zoom);

    if (zoneId === 'islands') {
      // Gentle concentric coastal wave rings
      for (let i = 1; i <= 3; i++) {
        const rr = sr * (0.28 + i * 0.22) + Math.sin(timeSec * 1.1 + i) * 3 * zoom;
        ctx.setLineDash([8 * zoom, 10 * zoom]);
        ctx.beginPath();
        ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    } else if (zoneId === 'mountains') {
      // Stylized low-poly mountain peak silhouettes
      const peaks = [
        { ox: -95, oy: -40, s: 44 },
        { ox: 15, oy: -80, s: 58 },
        { ox: 85, oy: 25, s: 40 },
      ];
      for (const pk of peaks) {
        const pp = worldToMapScreen(cx + pk.ox, cy + pk.oy, w, h);
        const s = pk.s * zoom;
        ctx.beginPath();
        ctx.moveTo(pp.x - s, pp.y + s * 0.55);
        ctx.lineTo(pp.x, pp.y - s * 0.75);
        ctx.lineTo(pp.x + s, pp.y + s * 0.55);
        ctx.closePath();
        ctx.stroke();
      }
    } else if (zoneId === 'valley') {
      // Sweeping golden valley contour arcs
      for (let i = -2; i <= 2; i++) {
        const oy = i * 48 * zoom;
        ctx.beginPath();
        ctx.moveTo(p.x - sr * 0.65, p.y + oy - 16 * zoom);
        ctx.quadraticCurveTo(p.x, p.y + oy + 26 * zoom, p.x + sr * 0.65, p.y + oy - 16 * zoom);
        ctx.stroke();
      }
    } else {
      // Twilight Park: cozy concentric meadow rings + subtle pine triangles
      for (let i = 1; i <= 2; i++) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, sr * (0.35 + i * 0.25), 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  const mapStyleParam = new URLSearchParams(window.location.search).get('mapStyle') || 'coastal';
  interface MapTheme {
    bg: string;
    wash: string;
    fogInner: [number, number, number];
    fogMid: [number, number, number];
    showStars: boolean;
    trailUnderlay: string;
    trailCleared: string;
    trailUnlocked: string;
    trailPeek: string;
    peekFill: string;
    peekStroke: string;
    peekText: string;
    nodeUnlockedFill: string;
    nodeUnlockedText: string;
    nodeClearedRing: string;
    labelText: string;
    labelShadow: string;
    bannerBg: string;
    bannerTextMode: 'zone' | 'dark';
  }
  const MAP_THEMES: Record<string, MapTheme> = {
    default: {
      bg: '#08111d',
      wash: 'rgba(7, 13, 22, 0.24)',
      fogInner: [9, 16, 27],
      fogMid: [12, 22, 36],
      showStars: true,
      trailUnderlay: 'rgba(10, 16, 26, 0.55)',
      trailCleared: 'rgba(235, 228, 212, 0.85)',
      trailUnlocked: 'rgba(202, 212, 222, 0.52)',
      trailPeek: 'rgba(182, 194, 208, 0.34)',
      peekFill: 'rgba(20, 30, 44, 0.82)',
      peekStroke: 'rgba(164, 178, 194, 0.42)',
      peekText: 'rgba(186, 198, 212, 0.62)',
      nodeUnlockedFill: '#1b2838',
      nodeUnlockedText: '#edf2f7',
      nodeClearedRing: 'rgba(245, 240, 228, 0.78)',
      labelText: 'rgba(228, 232, 238, 0.88)',
      labelShadow: 'rgba(7, 13, 22, 0.75)',
      bannerBg: 'rgba(10, 18, 29, 0.82)',
      bannerTextMode: 'zone',
    },
    cartography: {
      bg: '#e5dac4',
      wash: 'rgba(238, 228, 208, 0.34)',
      fogInner: [232, 222, 202],
      fogMid: [224, 213, 191],
      showStars: false,
      trailUnderlay: 'rgba(246, 240, 228, 0.65)',
      trailCleared: 'rgba(66, 54, 42, 0.88)',
      trailUnlocked: 'rgba(92, 78, 62, 0.62)',
      trailPeek: 'rgba(108, 94, 78, 0.42)',
      peekFill: 'rgba(236, 228, 212, 0.88)',
      peekStroke: 'rgba(96, 82, 66, 0.5)',
      peekText: 'rgba(84, 70, 56, 0.75)',
      nodeUnlockedFill: '#f7f1e3',
      nodeUnlockedText: '#2c241d',
      nodeClearedRing: '#2f2720',
      labelText: '#2a221b',
      labelShadow: 'rgba(248, 242, 230, 0.88)',
      bannerBg: 'rgba(248, 243, 232, 0.92)',
      bannerTextMode: 'dark',
    },
    coastal: {
      bg: '#6ba4bf',
      wash: 'rgba(164, 212, 232, 0.22)',
      fogInner: [224, 238, 246],
      fogMid: [204, 224, 236],
      showStars: false,
      trailUnderlay: 'rgba(24, 54, 74, 0.42)',
      trailCleared: 'rgba(252, 248, 238, 0.95)',
      trailUnlocked: 'rgba(235, 245, 250, 0.72)',
      trailPeek: 'rgba(60, 96, 118, 0.42)',
      peekFill: 'rgba(236, 245, 250, 0.84)',
      peekStroke: 'rgba(64, 102, 126, 0.48)',
      peekText: 'rgba(46, 78, 98, 0.75)',
      nodeUnlockedFill: '#f5f1e6',
      nodeUnlockedText: '#1d3240',
      nodeClearedRing: '#fffaf0',
      labelText: '#132634',
      labelShadow: 'rgba(238, 246, 250, 0.85)',
      bannerBg: 'rgba(248, 245, 238, 0.92)',
      bannerTextMode: 'dark',
    },
    espresso: {
      bg: '#16100d',
      wash: 'rgba(28, 20, 15, 0.30)',
      fogInner: [24, 17, 13],
      fogMid: [34, 24, 19],
      showStars: true,
      trailUnderlay: 'rgba(14, 9, 6, 0.62)',
      trailCleared: 'rgba(244, 226, 198, 0.88)',
      trailUnlocked: 'rgba(212, 188, 160, 0.54)',
      trailPeek: 'rgba(182, 158, 132, 0.34)',
      peekFill: 'rgba(34, 24, 19, 0.86)',
      peekStroke: 'rgba(208, 182, 150, 0.42)',
      peekText: 'rgba(218, 196, 168, 0.65)',
      nodeUnlockedFill: '#291e18',
      nodeUnlockedText: '#f6efe4',
      nodeClearedRing: 'rgba(248, 234, 212, 0.82)',
      labelText: 'rgba(244, 232, 216, 0.9)',
      labelShadow: 'rgba(16, 10, 7, 0.82)',
      bannerBg: 'rgba(32, 23, 18, 0.88)',
      bannerTextMode: 'zone',
    },
    moss: {
      bg: '#0c1714',
      wash: 'rgba(12, 26, 21, 0.28)',
      fogInner: [14, 27, 23],
      fogMid: [20, 38, 32],
      showStars: true,
      trailUnderlay: 'rgba(8, 16, 13, 0.58)',
      trailCleared: 'rgba(232, 238, 226, 0.86)',
      trailUnlocked: 'rgba(188, 210, 196, 0.52)',
      trailPeek: 'rgba(154, 182, 166, 0.35)',
      peekFill: 'rgba(19, 34, 29, 0.85)',
      peekStroke: 'rgba(162, 194, 174, 0.42)',
      peekText: 'rgba(184, 212, 194, 0.65)',
      nodeUnlockedFill: '#182b24',
      nodeUnlockedText: '#edf5ef',
      nodeClearedRing: 'rgba(236, 244, 234, 0.8)',
      labelText: 'rgba(226, 238, 228, 0.9)',
      labelShadow: 'rgba(8, 18, 14, 0.82)',
      bannerBg: 'rgba(16, 30, 25, 0.88)',
      bannerTextMode: 'zone',
    },
  };
  const mt = MAP_THEMES[mapStyleParam] ?? MAP_THEMES.default;

  function render(nowMs: number): void {
    if (!openState) return;
    requestAnimationFrame(render);

    const timeSec = nowMs * 0.001;
    panX += (targetPanX - panX) * 0.14;
    panY += (targetPanY - panY) * 0.14;
    zoom += (targetZoom - zoom) * 0.16;

    const w = overlayEl.clientWidth || window.innerWidth;
    const h = overlayEl.clientHeight || window.innerHeight;

    // Base backdrop + expandable low-poly biome world mesh
    ctx.fillStyle = mt.bg;
    ctx.fillRect(0, 0, w, h);
    renderWorldMapMesh(ctx, worldMesh, panX, panY, zoom, w, h);

    // Subtle atmospheric wash so web trails & nodes pop cleanly
    ctx.fillStyle = mt.wash;
    ctx.fillRect(0, 0, w, h);

    const completed = new Set(Object.keys(bestMap));
    const unlocked = getUnlockedLevelIds(completed);
    const peek = getFogPeekLevelIds(completed, unlocked);

    // Determine which zones have been discovered (at least 1 unlocked node)
    const discoveredZones = new Set<ZoneId>();
    for (const lvl of CAMPAIGN_LEVELS) {
      if (unlocked.has(lvl.id)) discoveredZones.add(lvl.zone);
    }

    // Draw Fog of War puffs over all undiscovered terrain BEFORE web threads/nodes
    const unlockedCoords = CAMPAIGN_LEVELS.filter((l) => unlocked.has(l.id));
    const [fiR, fiG, fiB] = mt.fogInner;
    const [fmR, fmG, fmB] = mt.fogMid;
    for (const puff of fogPuffs) {
      let minDist = Infinity;
      for (const u of unlockedCoords) {
        const d = Math.hypot(puff.x - u.mapX, puff.y - u.mapY);
        if (d < minDist) minDist = d;
      }
      // Clear fog within 135 world units of any unlocked level; softly feather up to 245
      const fogStrength = Math.max(0, Math.min(1, (minDist - 125) / 120));
      if (fogStrength <= 0.02) continue;

      const driftX = Math.sin(timeSec * puff.speed + puff.phase) * 10;
      const driftY = Math.cos(timeSec * puff.speed * 0.8 + puff.phase) * 8;
      const sp = worldToMapScreen(puff.x + driftX, puff.y + driftY, w, h);
      const sr = puff.r * zoom;
      if (sp.x + sr < 0 || sp.x - sr > w || sp.y + sr < 0 || sp.y - sr > h) continue;

      const a = Math.min(1, puff.alpha * fogStrength);
      const fg = ctx.createRadialGradient(sp.x, sp.y, sr * 0.22, sp.x, sp.y, sr);
      fg.addColorStop(0, `rgba(${fiR}, ${fiG}, ${fiB}, ${(a * 0.99).toFixed(3)})`);
      fg.addColorStop(0.62, `rgba(${fmR}, ${fmG}, ${fmB}, ${(a * 0.92).toFixed(3)})`);
      fg.addColorStop(1, `rgba(${fiR}, ${fiG}, ${fiB}, 0)`);
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle twinkling stars over the foggy outer expanse (dark themes only)
    if (mt.showStars) {
      for (const st of stars) {
        const sp = worldToMapScreen(st.x, st.y, w, h);
        if (sp.x < -10 || sp.x > w + 10 || sp.y < -10 || sp.y > h + 10) continue;
        const a = 0.14 + 0.14 * Math.sin(timeSec * 1.4 + st.phase);
        ctx.fillStyle = `rgba(210, 232, 255, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Draw cozy matte trail threads (only between unlocked nodes or to 1-hop fog-peek nodes)
    for (const lvl of CAMPAIGN_LEVELS) {
      if (!unlocked.has(lvl.id)) continue;
      const p1 = worldToMapScreen(lvl.mapX, lvl.mapY, w, h);
      for (const nextId of lvl.unlocks) {
        const nextLvl = LEVEL_BY_ID[nextId];
        if (!nextLvl) continue;
        const nextUnlocked = unlocked.has(nextId);
        const nextPeek = peek.has(nextId);
        if (!nextUnlocked && !nextPeek) continue;

        const p2 = worldToMapScreen(nextLvl.mapX, nextLvl.mapY, w, h);

        ctx.save();
        if (nextUnlocked) {
          const bothCleared = completed.has(lvl.id) && completed.has(nextId);
          // Subtle trail underlay for clean contrast over low-poly facets
          ctx.strokeStyle = mt.trailUnderlay;
          ctx.lineWidth = (bothCleared ? 5.0 : 3.8) * zoom;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();

          ctx.strokeStyle = bothCleared ? mt.trailCleared : mt.trailUnlocked;
          ctx.lineWidth = (bothCleared ? 2.8 : 2.0) * zoom;
          if (!bothCleared) ctx.setLineDash([6 * zoom, 5 * zoom]);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          ctx.strokeStyle = mt.trailPeek;
          ctx.lineWidth = 1.7 * zoom;
          ctx.setLineDash([4 * zoom, 6 * zoom]);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();
      }
    }
    void drawZoneBackdrop;

    // Draw 1-hop fog-peek nodes (mysterious '?' markers half-hidden in mist)
    for (const lvl of CAMPAIGN_LEVELS) {
      if (!peek.has(lvl.id)) continue;
      const p = worldToMapScreen(lvl.mapX, lvl.mapY, w, h);
      const r = 16 * zoom;
      ctx.save();
      ctx.fillStyle = mt.peekFill;
      ctx.strokeStyle = mt.peekStroke;
      ctx.lineWidth = 1.5 * zoom;
      ctx.setLineDash([4 * zoom, 4 * zoom]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = mt.peekText;
      ctx.font = `700 ${Math.round(12.5 * zoom)}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', p.x, p.y + 0.5);
      ctx.restore();
    }

    // Draw unlocked & completed level nodes (matte tabletop course tokens — no neon bloom)
    for (const lvl of CAMPAIGN_LEVELS) {
      if (!unlocked.has(lvl.id)) continue;
      const p = worldToMapScreen(lvl.mapX, lvl.mapY, w, h);
      const zone = ZONES[lvl.zone];
      const isCleared = completed.has(lvl.id);
      const isSelected = selectedId === lvl.id;
      const r = (isSelected ? 23 : 19.5) * zoom;

      ctx.save();
      // Subtle selection ring (warm cream or dark ink instead of neon glow)
      if (isSelected) {
        const pulse = 1 + 0.08 * Math.sin(timeSec * 2.8);
        ctx.strokeStyle = mt.nodeClearedRing;
        ctx.lineWidth = 2.6 * zoom;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 1.28 * pulse, 0, Math.PI * 2);
        ctx.stroke();
      } else if (!isCleared) {
        ctx.strokeStyle = mt.trailPeek;
        ctx.lineWidth = 1.6 * zoom;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 1.18, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Soft ground drop shadow
      ctx.fillStyle = 'rgba(5, 10, 18, 0.36)';
      ctx.beginPath();
      ctx.arc(p.x, p.y + 3 * zoom, r, 0, Math.PI * 2);
      ctx.fill();

      // Matte token fill & crisp rim
      ctx.fillStyle = isCleared ? zone.color : mt.nodeUnlockedFill;
      ctx.strokeStyle = isCleared ? mt.nodeClearedRing : zone.color;
      ctx.lineWidth = 2.4 * zoom;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Node index
      ctx.fillStyle = isCleared ? '#0e1722' : mt.nodeUnlockedText;
      ctx.font = `800 ${Math.round(13 * zoom)}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(lvl.index), p.x, p.y + 0.5);

      // Small level name label below node with soft legibility shadow
      if (zoom >= 0.55) {
        ctx.font = `${isSelected ? 700 : 600} ${Math.round(10.5 * zoom)}px system-ui, -apple-system, sans-serif`;
        ctx.fillStyle = mt.labelShadow;
        ctx.fillText(lvl.name, p.x, p.y + r + 13 * zoom);
        ctx.fillStyle = mt.labelText;
        ctx.fillText(lvl.name, p.x, p.y + r + 12 * zoom);
      }

      // Warm muted gold checkmark badge on cleared nodes
      if (isCleared) {
        const bx = p.x + r * 0.72;
        const by = p.y - r * 0.72;
        ctx.fillStyle = '#e5c46b';
        ctx.strokeStyle = '#182230';
        ctx.lineWidth = 1.4 * zoom;
        ctx.beginPath();
        ctx.arc(bx, by, 6.2 * zoom, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#141a24';
        ctx.font = `800 ${Math.round(8.2 * zoom)}px system-ui, sans-serif`;
        ctx.fillText('✓', bx, by + 0.5);
      }
      ctx.restore();
    }

    // Zone titles for discovered zones
    const zoneLabelPos: Record<ZoneId, { x: number; y: number }> = {
      park: { x: 0, y: -405 },
      islands: { x: 470, y: -335 },
      mountains: { x: -470, y: -335 },
      valley: { x: 0, y: 175 },
    };

    for (const zid of discoveredZones) {
      const z = ZONES[zid];
      // Place the label nicely above the discovered nodes in that zone
      const zNodes = CAMPAIGN_LEVELS.filter((l) => l.zone === zid && unlocked.has(l.id));
      if (zNodes.length === 0) continue;
      let avgX = 0;
      let minY = Infinity;
      for (const n of zNodes) {
        avgX += n.mapX;
        if (n.mapY < minY) minY = n.mapY;
      }
      avgX /= zNodes.length;
      const anchorX = zNodes.length >= 4 ? zoneLabelPos[zid].x : avgX;
      const anchorY = minY - 56;
      const sp = worldToMapScreen(anchorX, anchorY, w, h);

      ctx.save();
      ctx.font = `800 ${Math.max(10, Math.round(12 * zoom))}px system-ui, -apple-system, sans-serif`;
      const text = z.name.toUpperCase();
      const tw = ctx.measureText(text).width;
      const padX = 11 * zoom;
      const pillH = 22 * zoom;
      ctx.fillStyle = mt.bannerBg;
      ctx.strokeStyle = mt.bannerTextMode === 'dark' ? 'rgba(45, 38, 30, 0.28)' : z.color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(sp.x - tw * 0.5 - padX, sp.y - pillH * 0.5, tw + padX * 2, pillH, pillH * 0.5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = mt.bannerTextMode === 'dark' ? '#26201a' : z.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, sp.x, sp.y + 0.5);
      ctx.restore();
    }
  }

  // Pointer interactions: pan, pinch-zoom, and tap unlocked nodes
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointers.size === 2) {
      const pts = [...activePointers.values()];
      lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      dragging = false;
      return;
    }
    dragging = true;
    dragMoved = false;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    lastDragX = e.clientX;
    lastDragY = e.clientY;
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 2) {
      const pts = [...activePointers.values()];
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (lastPinchDist > 10) {
        targetZoom = Math.max(0.42, Math.min(1.55, targetZoom * (dist / lastPinchDist)));
      }
      lastPinchDist = dist;
      return;
    }

    if (!dragging) return;
    const dx = e.clientX - lastDragX;
    const dy = e.clientY - lastDragY;
    lastDragX = e.clientX;
    lastDragY = e.clientY;
    if (Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY) > 6) {
      dragMoved = true;
    }
    targetPanX -= dx / zoom;
    targetPanY -= dy / zoom;
  });

  const handlePointerEnd = (e: PointerEvent): void => {
    activePointers.delete(e.pointerId);
    if (!dragging) return;
    dragging = false;

    if (!dragMoved) {
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const world = screenToMapWorld(sx, sy, rect.width, rect.height);
      const completed = new Set(Object.keys(bestMap));
      const unlocked = getUnlockedLevelIds(completed);

      let hit: LevelDef | null = null;
      let hitDist = 34 / zoom;
      for (const lvl of CAMPAIGN_LEVELS) {
        if (!unlocked.has(lvl.id)) continue;
        const d = Math.hypot(world.x - lvl.mapX, world.y - lvl.mapY);
        if (d < hitDist) {
          hitDist = d;
          hit = lvl;
        }
      }
      if (hit) {
        selectedId = hit.id;
        targetPanX = hit.mapX;
        targetPanY = hit.mapY;
        updateCard();
      } else if (selectedId !== null) {
        selectedId = null;
        updateCard();
      }
    }
  };

  canvas.addEventListener('pointerup', handlePointerEnd);
  canvas.addEventListener('pointercancel', handlePointerEnd);
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const f = e.deltaY > 0 ? 0.9 : 1.1;
      targetZoom = Math.max(0.42, Math.min(1.55, targetZoom * f));
    },
    { passive: false },
  );

  window.addEventListener('resize', () => {
    if (openState) resizeCanvas();
  });

  const btnClose = overlayEl.querySelector('#ls-btn-close');
  btnClose?.addEventListener('click', () => {
    close();
    onClose();
  });

  function pickDefaultFocus(unlocked: Set<string>, completed: Set<string>): string {
    for (const lvl of CAMPAIGN_LEVELS) {
      if (unlocked.has(lvl.id) && !completed.has(lvl.id)) {
        return lvl.id;
      }
    }
    return 'park-1';
  }

  function open(focusLevelId?: string, canResume = false): void {
    openState = true;
    overlayEl.classList.remove('hidden');
    btnClose?.classList.toggle('hidden', !canResume);
    resizeCanvas();
    const completed = new Set(Object.keys(bestMap));
    const unlocked = getUnlockedLevelIds(completed);
    if (focusLevelId && unlocked.has(focusLevelId)) {
      selectedId = focusLevelId;
    } else {
      selectedId = pickDefaultFocus(unlocked, completed);
    }
    const focus = LEVEL_BY_ID[selectedId];
    if (focus) {
      panX = targetPanX = focus.mapX;
      panY = targetPanY = focus.mapY;
    }
    updateCard();
    requestAnimationFrame(render);
  }

  function close(): void {
    openState = false;
    overlayEl.classList.add('hidden');
  }

  function refresh(nextBestMap: Record<string, number>): void {
    bestMap = { ...nextBestMap };
    if (openState) updateCard();
  }

  function setView(px: number, py: number, z: number): void {
    panX = targetPanX = px;
    panY = targetPanY = py;
    zoom = targetZoom = z;
  }

  return {
    open,
    close,
    isOpen: () => openState,
    refresh,
    setView,
  };
}
