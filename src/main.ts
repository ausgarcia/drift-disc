import { sound } from './audio';
import { generateCourse, generateLevelCourse, getTerrainHeightAt } from './courseGen';
import { DISC_ORDER, DISCS } from './discs';
import { CAMPAIGN_LEVELS, LEVEL_BY_ID, LevelDef, ZONES } from './levels';
import { createLevelSelect } from './levelSelect';
import { createThrownDisc, predictFlightArc, stepDiscPhysics, THROW_RELEASE_HEIGHT } from './physics';
import {
  AimState,
  Camera,
  drawWindCompass,
  GameRenderer,
  screenVecToWorldAngle,
  worldToScreen,
} from './renderer';
import { getTodayKey } from './rng';
import {
  getCampaignBestMap,
  getDailyBest,
  getTheme,
  nextPracticeSeed,
  recordCampaignScore,
  recordDailyScore,
  setTheme,
} from './storage';
import {
  ActiveDisc,
  Course,
  DiscId,
  HandStyle,
  Particle,
  ReleaseAngle,
  ThemeMode,
  Vec3,
} from './types';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const windCompassCanvas = document.getElementById('wind-compass') as HTMLCanvasElement;

const elCourseMode = document.getElementById('course-mode')!;
const elCourseDate = document.getElementById('course-date')!;
const elBasketsRow = document.getElementById('baskets-row')!;
const elWindSpeed = document.getElementById('wind-speed')!;
const elStrokePill = document.getElementById('stroke-pill')!;
const elStrokeCount = document.getElementById('stroke-count')!;
const elStrokeLabel = document.getElementById('stroke-label')!;
const elToast = document.getElementById('toast')!;
const elAimHint = document.getElementById('aim-hint')!;
const elHandLabel = document.getElementById('hand-label')!;
const elDiscBag = document.getElementById('disc-bag')!;

const btnMap = document.getElementById('btn-map')!;
const elCoursePill = document.getElementById('course-pill')!;
const btnOverview = document.getElementById('btn-overview')!;
const btnRecenter = document.getElementById('btn-recenter')!;
const btnTheme = document.getElementById('btn-theme')!;
const btnSound = document.getElementById('btn-sound')!;
const btnMenu = document.getElementById('btn-menu')!;
const btnHand = document.getElementById('btn-hand')!;
const btnThrowInfo = document.getElementById('btn-throw-info')!;

const menuModal = document.getElementById('menu-modal')!;
const throwGuideModal = document.getElementById('throw-guide-modal')!;
const summaryModal = document.getElementById('summary-modal')!;
const throwPopover = document.getElementById('throw-popover')!;
const elThrowPopoverTitle = document.getElementById('throw-popover-title')!;
const elThrowPopoverBadge = document.getElementById('throw-popover-badge')!;
const elThrowPopoverBody = document.getElementById('throw-popover-body')!;
const elSummaryBadge = document.getElementById('summary-badge')!;
const elSummaryTitle = document.getElementById('summary-title')!;
const elSummaryScore = document.getElementById('summary-score')!;
const elSummaryBestPill = document.getElementById('summary-best-pill')!;
const elSummaryWindPill = document.getElementById('summary-wind-pill')!;
const elSummaryBaskets = document.getElementById('summary-baskets')!;
const elSummaryUnlocks = document.getElementById('summary-unlocks')!;
const btnSummaryPractice = document.getElementById('btn-summary-practice')!;
const levelSelectOverlay = document.getElementById('level-select-overlay')!;
const levelSelectCanvas = document.getElementById('level-select-canvas') as HTMLCanvasElement;
const levelSelectCard = document.getElementById('level-select-card')!;

const renderer = new GameRenderer();
const levelSelect = createLevelSelect(
  levelSelectOverlay,
  levelSelectCanvas,
  levelSelectCard,
  (lvl) => {
    sound.playClick();
    loadCampaignLevel(lvl);
  },
  () => {
    sound.playClick();
  },
);

const THEME_ORDER: ThemeMode[] = ['dusk', 'autumn', 'sakura', 'alpine', 'morning'];
const THEME_LABELS: Record<ThemeMode, string> = {
  dusk: 'Twilight Pine',
  autumn: 'Autumn Maple',
  sakura: 'Sakura Dusk',
  alpine: 'Alpine Fjord',
  morning: 'Sunlit Coast',
};
const THEME_META_COLOR: Record<ThemeMode, string> = {
  dusk: '#101726',
  autumn: '#161b24',
  sakura: '#1a1629',
  alpine: '#0d1826',
  morning: '#8cc7d8',
};

const THROW_DESCRIPTIONS: Record<
  HandStyle | ReleaseAngle,
  { title: string; badge: string; body: string }
> = {
  backhand: {
    title: 'Backhand (RHBH)',
    badge: 'Turns Right → Fades Left',
    body: 'Standard throw: drifts slightly right at high speed, then finishes with a predictable left fade as it slows down.',
  },
  forehand: {
    title: 'Forehand (RHFH)',
    badge: 'Turns Left → Fades Right',
    body: 'Mirrors backhand flight: turns left early, then fades right at the end. Ideal for curving right around trees.',
  },
  tomahawk: {
    title: 'Tomahawk (Overhand)',
    badge: 'High Arc Over Trees',
    body: 'Vertical overhand lob that climbs steeply right out of your hand to clear close trees, corkscrews tightly, and drops with minimal skip.',
  },
  hyzer: {
    title: 'Hyzer Release',
    badge: 'Outside Edge Down',
    body: 'Holds a smooth sweeping arc toward your fade side (left on Backhand, right on Forehand). Resists turning over in headwinds.',
  },
  flat: {
    title: 'Flat Release',
    badge: 'Natural S-Curve',
    body: 'Level flight plate lets the disc follow its natural flight numbers for maximum glide and the straightest overall carry.',
  },
  anhyzer: {
    title: 'Anhyzer Release',
    badge: 'Outside Edge Up',
    body: 'Bends early toward your turn side (right on Backhand, left on Forehand) before flattening out. Great for bending around obstacles.',
  },
};

const DISC_GRAB_RADIUS = 52;

const params = new URLSearchParams(window.location.search);
const urlStyle = params.get('style') as ThemeMode | null;
let theme: ThemeMode = urlStyle && THEME_ORDER.includes(urlStyle) ? urlStyle : getTheme();
let popoverTimer: number | null = null;
let currentLevel: LevelDef | null = LEVEL_BY_ID['park-1'] ?? null;
let course: Course = currentLevel ? generateLevelCourse(currentLevel) : generateCourse('daily');
let lie: Vec3 = { ...course.tee };
let lastSafeLie: Vec3 = { ...course.tee };
let activeDisc: ActiveDisc | null = null;
let selectedDiscId: DiscId = 'driver';
let hand: HandStyle = 'backhand';
let releaseAngle: ReleaseAngle = 'flat';
let totalStrokes = 0;
let strokesSinceLastSink = 0;
let sunkCount = 0;
let overviewMode = false;
let hasActiveLevel = false;
let hasThrownOnce = false;
let particles: Particle[] = [];
let toastTimer: number | null = null;
let pendingResetTimer: number | null = null;
let shareText = '';
let lastCompassYaw = NaN;

const cam: Camera = {
  x: course.tee.x,
  y: course.tee.y,
  zoom: 1.05,
  yaw: 0,
  targetX: course.tee.x,
  targetY: course.tee.y,
  targetZoom: 1.05,
  targetYaw: 0,
};

const aim: AimState = {
  dragging: false,
  aimAngle: 0,
  power: 0,
  previewPoints: [],
  pullScreenX: 0,
  pullScreenY: 0,
};

// Pointer tracking: drag inside disc ring = aim/throw, drag outside = rotate camera
const activePointers = new Map<number, { x: number; y: number }>();
let activeDragPointerId: number | null = null;
let activeDragMode: 'aim' | 'rotate' | null = null;
let dragStartX = 0;
let dragStartY = 0;
let rotateLastX = 0;
let lastPinchDist = 0;
let lastPinchAngle = 0;

function applyTheme(next: ThemeMode, announce = false): void {
  theme = next;
  document.documentElement.setAttribute('data-theme', theme === 'morning' ? 'morning' : 'dusk');
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', THEME_META_COLOR[theme]);
  }
  setTheme(theme);
  lastCompassYaw = NaN;
  drawWindCompass(windCompassCanvas, course.wind, theme, cam.yaw);
  if (announce) {
    showToast(`Course style: ${THEME_LABELS[theme]}`, 1500);
  }
}

function showToast(msg: string, duration = 2000): void {
  elToast.textContent = msg;
  elToast.classList.add('show');
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    elToast.classList.remove('show');
  }, duration);
}

function getOverviewZoom(): number {
  const minDim = Math.min(window.innerWidth, window.innerHeight);
  const scaleFactor = 34 / Math.max(24, course.width);
  return Math.max(0.22, Math.min(0.62, (minDim / 1180) * scaleFactor));
}

function getPlayZoom(): number {
  const minDim = Math.min(window.innerWidth, window.innerHeight);
  return Math.max(0.88, Math.min(1.22, minDim / 410));
}

function focusOn(x: number, y: number, zoom?: number): void {
  cam.targetX = x;
  cam.targetY = y;
  if (zoom !== undefined) cam.targetZoom = zoom;
}

function applyLoadedCourse(toastText: string): void {
  hasActiveLevel = true;
  levelSelect.close();
  lie = { ...course.tee };
  lastSafeLie = { ...course.tee };
  activeDisc = null;
  totalStrokes = 0;
  strokesSinceLastSink = 0;
  sunkCount = 0;
  overviewMode = false;
  particles = [];
  aim.dragging = false;
  aim.previewPoints = [];

  btnOverview.classList.remove('active');
  summaryModal.classList.add('hidden');
  menuModal.classList.add('hidden');
  throwGuideModal.classList.add('hidden');

  const z = getPlayZoom();
  cam.x = lie.x;
  cam.y = lie.y;
  cam.zoom = z;
  cam.yaw = 0;
  cam.targetYaw = 0;
  focusOn(lie.x, lie.y, z);

  updateHud();
  lastCompassYaw = NaN;
  drawWindCompass(windCompassCanvas, course.wind, theme, cam.yaw);
  showToast(toastText, 2400);
}

function loadCourse(mode: 'daily' | 'practice', seed?: number): void {
  if (pendingResetTimer !== null) {
    window.clearTimeout(pendingResetTimer);
    pendingResetTimer = null;
  }
  currentLevel = null;
  course = generateCourse(mode, seed);
  applyLoadedCourse(
    mode === 'daily'
      ? `Daily ${course.archetype} • ${course.wind.mph} mph wind`
      : `${course.archetype} • ${course.wind.mph} mph wind`,
  );
}

function loadCampaignLevel(level: LevelDef): void {
  if (pendingResetTimer !== null) {
    window.clearTimeout(pendingResetTimer);
    pendingResetTimer = null;
  }
  currentLevel = level;
  const zone = ZONES[level.zone];
  if (theme !== zone.theme) {
    applyTheme(zone.theme, false);
  }
  course = generateLevelCourse(level);
  const windStr = level.windMph === 0 ? 'Calm' : `${level.windMph} mph wind`;
  applyLoadedCourse(`${level.name} • Limit ${level.strokeLimit} • ${windStr}`);
}

function updateHud(): void {
  if (course.mode === 'campaign' && currentLevel) {
    elCourseMode.textContent = ZONES[currentLevel.zone].name.toUpperCase();
    elCourseDate.textContent = `L${currentLevel.index} · ${currentLevel.name}`;
  } else {
    elCourseMode.textContent = course.mode === 'daily' ? 'DAILY' : 'PRACTICE';
    elCourseDate.textContent = course.dateLabel;
  }
  elWindSpeed.textContent = course.wind.mph === 0 ? 'Calm' : `${course.wind.mph} mph`;
  if (course.strokeLimit !== undefined) {
    elStrokeCount.textContent = `${totalStrokes}/${course.strokeLimit}`;
    elStrokeLabel.textContent = 'LIMIT';
    const remaining = course.strokeLimit - totalStrokes;
    elStrokePill.classList.toggle('low-strokes', remaining <= 2 && sunkCount < course.baskets.length);
  } else {
    elStrokeCount.textContent = String(totalStrokes);
    elStrokeLabel.textContent = 'THROWS';
    elStrokePill.classList.remove('low-strokes');
  }
  elHandLabel.textContent =
    hand === 'backhand' ? 'Backhand' : hand === 'forehand' ? 'Forehand' : 'Tomahawk';

  elBasketsRow.innerHTML = '';
  for (const b of course.baskets) {
    const dot = document.createElement('button');
    dot.className = `basket-dot${b.sunk ? ' sunk' : ''}`;
    dot.style.background = b.color;
    dot.textContent = b.sunk ? '✓' : String(b.id + 1);
    dot.title = `${b.name} Basket${b.sunk ? ` (Sunk in ${b.strokesToSink})` : ''}`;
    dot.addEventListener('click', () => {
      sound.playClick();
      overviewMode = false;
      btnOverview.classList.remove('active');
      focusOn(b.x, b.y, getPlayZoom() * 0.95);
    });
    elBasketsRow.appendChild(dot);
  }

  elDiscBag.innerHTML = '';
  for (const id of DISC_ORDER) {
    const spec = DISCS[id];
    const btn = document.createElement('button');
    btn.className = `disc-card${id === selectedDiscId ? ' active' : ''}`;
    btn.style.setProperty('--disc-color', spec.color);
    btn.innerHTML = `
      <span class="disc-swatch"></span>
      <span class="disc-name">${spec.shortName}</span>
      <span class="disc-nums">${spec.flightNumbers.join(' | ')}</span>
    `;
    btn.addEventListener('click', () => {
      if (activeDisc?.inFlight) return;
      selectedDiscId = id;
      sound.playClick();
      updateHud();
    });
    elDiscBag.appendChild(btn);
  }

  document.querySelectorAll<HTMLButtonElement>('.angle-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.angle === releaseAngle);
  });

  btnSound.style.opacity = sound.getMuted() ? '0.45' : '1';
}

function buildShareScorecard(): string {
  const ordered = [...course.baskets].sort((a, b) => a.sinkOrder - b.sinkOrder);
  const header =
    course.mode === 'daily'
      ? `Drift Disc • ${course.dateLabel}`
      : `Drift Disc • Practice ${course.dateLabel}`;
  const routeLine = ordered.map((b) => b.emoji).join('');
  const strokesLine = ordered.map((b) => `${b.strokesToSink}`).join(' · ');
  return `${header}\n${totalStrokes} Throws | Wind ${course.wind.mph} mph\n${routeLine}\n(${strokesLine})`;
}

function showRoundComplete(outOfStrokes = false): void {
  const today = getTodayKey();
  elSummaryBadge.classList.toggle('failed', outOfStrokes);
  elSummaryWindPill.textContent = `Wind: ${course.wind.mph} mph`;
  elSummaryUnlocks.classList.add('hidden');

  if (course.mode === 'campaign' && currentLevel) {
    btnSummaryPractice.classList.add('hidden');
    if (outOfStrokes) {
      elSummaryBadge.textContent = `${ZONES[currentLevel.zone].name} • Level ${currentLevel.index}`;
      elSummaryTitle.textContent = 'Out of Throws';
      elSummaryScore.innerHTML = `${sunkCount} <span class="summary-score-denom">/ ${course.baskets.length} baskets</span>`;
      elSummaryBestPill.textContent = `Limit: ${course.strokeLimit} throws`;
    } else {
      const best = recordCampaignScore(currentLevel.id, totalStrokes);
      levelSelect.refresh(getCampaignBestMap());
      const unlockedNames = currentLevel.unlocks
        .map((id) => LEVEL_BY_ID[id]?.name)
        .filter(Boolean);
      elSummaryBadge.textContent = `${ZONES[currentLevel.zone].name} • Level ${currentLevel.index}`;
      elSummaryTitle.textContent = `${currentLevel.name} Cleared!`;
      elSummaryScore.innerHTML = `${totalStrokes} <span class="summary-score-denom">/ ${course.strokeLimit} throws</span>`;
      elSummaryBestPill.textContent = `Best: ${best} throws`;
      if (unlockedNames.length > 0) {
        elSummaryUnlocks.textContent = `Unlocked: ${unlockedNames.join(' • ')}`;
        elSummaryUnlocks.classList.remove('hidden');
      }
    }
  } else {
    btnSummaryPractice.classList.remove('hidden');
    const best =
      course.mode === 'daily'
        ? recordDailyScore(today.key, totalStrokes)
        : undefined;

    elSummaryBadge.textContent =
      course.mode === 'daily' ? `Daily Course • ${course.dateLabel}` : 'Practice Island';
    elSummaryTitle.textContent = 'Round Complete!';
    elSummaryScore.innerHTML = `${totalStrokes} <span class="summary-score-denom">throws</span>`;
    elSummaryBestPill.textContent =
      best !== undefined ? `Best today: ${best}` : `${course.baskets.length} baskets sunk`;
  }

  const ordered = [...course.baskets].sort((a, b) => (a.sinkOrder || 99) - (b.sinkOrder || 99));
  elSummaryBaskets.innerHTML = '';
  for (const b of ordered) {
    const hole = document.createElement('div');
    hole.className = 'summary-hole';
    const dot = document.createElement('div');
    dot.className = 'summary-hole-dot';
    dot.style.background = b.color;
    dot.textContent = String(b.id + 1);
    const strokes = document.createElement('div');
    strokes.className = 'summary-hole-strokes';
    strokes.textContent = b.sunk ? `${b.strokesToSink}` : '—';
    hole.appendChild(dot);
    hole.appendChild(strokes);
    elSummaryBaskets.appendChild(hole);
  }

  shareText = buildShareScorecard();
  summaryModal.classList.remove('hidden');
}

function checkStrokeLimitExceeded(): boolean {
  if (
    course.mode === 'campaign' &&
    course.strokeLimit !== undefined &&
    totalStrokes >= course.strokeLimit &&
    sunkCount < course.baskets.length
  ) {
    showRoundComplete(true);
    return true;
  }
  return false;
}

function handleBasketSink(basketId: number): void {
  const basket = course.baskets.find((b) => b.id === basketId);
  if (!basket || basket.sunk) return;

  sunkCount += 1;
  basket.sunk = true;
  basket.sinkOrder = sunkCount;
  basket.strokesToSink = strokesSinceLastSink;
  basket.chainSwingVel = 9.5;
  basket.vanishProgress = 0.001;

  // Rising spiral sparkles as the basket spins & retracts into the ground
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    const rad = 0.35 + (i % 3) * 0.12;
    particles.push({
      x: basket.x + Math.cos(ang) * rad,
      y: basket.y + Math.sin(ang) * rad,
      z: basket.z + 0.15 + (i / 16) * 0.55,
      vx: -Math.sin(ang) * 1.1,
      vy: Math.cos(ang) * 1.1,
      vz: 1.8 + Math.random() * 1.4,
      life: 0,
      maxLife: 0.75 + Math.random() * 0.3,
      size: 2.6 + Math.random() * 2,
      color: i % 2 === 0 ? basket.color : '#ffe89e',
      kind: 'sparkle',
    });
  }

  sound.playChains(sunkCount - 1);

  const label =
    strokesSinceLastSink === 1
      ? `ACE! ${basket.name} in 1!`
      : `Sunk ${basket.name} in ${strokesSinceLastSink}!`;
  showToast(label, 2200);
  strokesSinceLastSink = 0;

  // Next shot starts from the EXACT center of where the basket stood
  lie = { x: basket.x, y: basket.y, z: basket.z };
  lastSafeLie = { ...lie };

  updateHud();

  if (pendingResetTimer !== null) window.clearTimeout(pendingResetTimer);
  pendingResetTimer = window.setTimeout(() => {
    pendingResetTimer = null;
    activeDisc = null;
    if (sunkCount >= course.baskets.length) {
      showRoundComplete(false);
    } else if (!checkStrokeLimitExceeded()) {
      focusOn(lie.x, lie.y, getPlayZoom());
    }
  }, 900);
}

function handleWaterSplash(): void {
  sound.playSplash();
  totalStrokes += 1;
  strokesSinceLastSink += 1;
  updateHud();
  showToast('Splash! +1 Penalty Stroke', 1900);

  if (pendingResetTimer !== null) window.clearTimeout(pendingResetTimer);
  pendingResetTimer = window.setTimeout(() => {
    pendingResetTimer = null;
    activeDisc = null;
    lie = { ...lastSafeLie };
    if (!checkStrokeLimitExceeded()) {
      focusOn(lie.x, lie.y, getPlayZoom());
    }
  }, 850);
}

function handleCameToRest(pos: Vec3): void {
  const gz = getTerrainHeightAt(course, pos.x, pos.y);
  lie = { x: pos.x, y: pos.y, z: gz };
  lastSafeLie = { ...lie };
  activeDisc = null;

  if (checkStrokeLimitExceeded()) return;

  const nearBasket = course.baskets.some(
    (b) => !b.sunk && Math.hypot(b.x - lie.x, b.y - lie.y) < 3.4,
  );
  if (nearBasket && selectedDiscId === 'driver') {
    selectedDiscId = 'putter';
    updateHud();
  }
  focusOn(lie.x, lie.y, getPlayZoom());
}

function normalizeAngleDelta(delta: number): number {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// --- Input handling: Drag disc ring to aim/throw; drag outside ring to rotate camera ---
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
  if (
    levelSelect.isOpen() ||
    !menuModal.classList.contains('hidden') ||
    !summaryModal.classList.contains('hidden') ||
    !throwGuideModal.classList.contains('hidden')
  ) {
    return;
  }

  canvas.setPointerCapture(e.pointerId);
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (activePointers.size === 2) {
    activeDragPointerId = null;
    activeDragMode = null;
    aim.dragging = false;
    aim.previewPoints = [];
    const pts = [...activePointers.values()];
    lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    lastPinchAngle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
    return;
  }

  const canAim = !activeDisc?.inFlight && pendingResetTimer === null;
  const discScreen = worldToScreen(
    lie.x,
    lie.y,
    lie.z + THROW_RELEASE_HEIGHT,
    cam,
    window.innerWidth,
    window.innerHeight,
  );
  const distToDisc = Math.hypot(e.clientX - discScreen.x, e.clientY - discScreen.y);

  activeDragPointerId = e.pointerId;
  dragStartX = e.clientX;
  dragStartY = e.clientY;
  rotateLastX = e.clientX;

  if (canAim && e.button !== 2 && distToDisc <= DISC_GRAB_RADIUS) {
    activeDragMode = 'aim';
    aim.dragging = true;
    aim.power = 0;
    aim.previewPoints = [];
    aim.pullScreenX = e.clientX;
    aim.pullScreenY = e.clientY;
    hideThrowPopover();
    sound.haptic('light');
  } else {
    activeDragMode = 'rotate';
    aim.dragging = false;
    aim.previewPoints = [];
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!activePointers.has(e.pointerId)) return;
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (activePointers.size === 2) {
    const pts = [...activePointers.values()];
    const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    const ang = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);

    if (lastPinchDist > 10) {
      const scale = dist / lastPinchDist;
      cam.targetZoom = Math.max(0.22, Math.min(1.65, cam.targetZoom * scale));
    }

    const dAng = normalizeAngleDelta(ang - lastPinchAngle);
    if (Math.abs(dAng) < 0.4) {
      cam.targetYaw += dAng;
    }

    // Keep zoom locked on the current disc location (no two-finger panning)
    const lockPos = activeDisc?.inFlight ? activeDisc.pos : lie;
    cam.targetX = lockPos.x;
    cam.targetY = lockPos.y;

    lastPinchDist = dist;
    lastPinchAngle = ang;
    return;
  }

  if (e.pointerId !== activeDragPointerId) return;

  if (activeDragMode === 'rotate') {
    const dx = e.clientX - rotateLastX;
    rotateLastX = e.clientX;
    // Inverted horizontal drag-to-rotate so dragging feels natural
    cam.targetYaw -= dx * 0.0085;
    return;
  }

  if (activeDragMode === 'aim') {
    const discScreen = worldToScreen(
      lie.x,
      lie.y,
      lie.z + THROW_RELEASE_HEIGHT,
      cam,
      window.innerWidth,
      window.innerHeight,
    );
    const pullX = e.clientX - discScreen.x;
    const pullY = e.clientY - discScreen.y;
    const pullDist = Math.hypot(pullX, pullY);

    aim.pullScreenX = e.clientX;
    aim.pullScreenY = e.clientY;

    if (pullDist < 18) {
      aim.power = 0;
      aim.previewPoints = [];
      return;
    }

    aim.aimAngle = screenVecToWorldAngle(-pullX, -pullY, cam.yaw);
    aim.power = Math.min(1, (pullDist - 16) / 155);
    aim.previewPoints = predictFlightArc(
      lie,
      aim.aimAngle,
      aim.power,
      DISCS[selectedDiscId],
      hand,
      releaseAngle,
      course,
    );
  }
});

function releasePointer(e: PointerEvent): void {
  activePointers.delete(e.pointerId);
  if (e.pointerId !== activeDragPointerId) return;

  const mode = activeDragMode;
  activeDragPointerId = null;
  activeDragMode = null;

  if (mode === 'aim' && aim.dragging && aim.power >= 0.08 && !activeDisc?.inFlight) {
    const spec = DISCS[selectedDiscId];
    activeDisc = createThrownDisc(lie, aim.aimAngle, aim.power, spec, hand, releaseAngle, course);
    totalStrokes += 1;
    strokesSinceLastSink += 1;
    hasThrownOnce = true;
    elAimHint.classList.add('hidden');
    sound.playThrow(aim.power);
    updateHud();
  }

  aim.dragging = false;
  aim.power = 0;
  aim.previewPoints = [];
  // Keep dragStart vars used cleanly
  void dragStartX;
  void dragStartY;
}

canvas.addEventListener('pointerup', releasePointer);
canvas.addEventListener('pointercancel', releasePointer);

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 0.9 : 1.1;
    cam.targetZoom = Math.max(0.22, Math.min(1.65, cam.targetZoom * factor));
    const lockPos = activeDisc?.inFlight ? activeDisc.pos : lie;
    cam.targetX = lockPos.x;
    cam.targetY = lockPos.y;
  },
  { passive: false },
);

window.addEventListener('keydown', (e) => {
  if (e.key === 'q' || e.key === 'Q' || e.key === 'ArrowLeft') {
    cam.targetYaw -= Math.PI / 4;
  } else if (e.key === 'e' || e.key === 'E' || e.key === 'ArrowRight') {
    cam.targetYaw += Math.PI / 4;
  }
});

function showThrowPopover(key: HandStyle | ReleaseAngle): void {
  const info = THROW_DESCRIPTIONS[key];
  elThrowPopoverTitle.textContent = info.title;
  elThrowPopoverBadge.textContent = info.badge;
  elThrowPopoverBody.textContent = info.body;
  throwPopover.classList.remove('hidden');
  if (popoverTimer !== null) window.clearTimeout(popoverTimer);
  popoverTimer = window.setTimeout(() => {
    throwPopover.classList.add('hidden');
    popoverTimer = null;
  }, 4200);
}

function hideThrowPopover(): void {
  throwPopover.classList.add('hidden');
  if (popoverTimer !== null) {
    window.clearTimeout(popoverTimer);
    popoverTimer = null;
  }
}

// --- UI Button Bindings ---
btnHand.addEventListener('click', () => {
  hand = hand === 'backhand' ? 'forehand' : hand === 'forehand' ? 'tomahawk' : 'backhand';
  sound.playClick();
  updateHud();
  showThrowPopover(hand);
});

document.querySelectorAll<HTMLButtonElement>('.angle-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const next = btn.dataset.angle as ReleaseAngle;
    if (!next) return;
    releaseAngle = next;
    sound.playClick();
    updateHud();
    showThrowPopover(next);
  });
});

document.getElementById('btn-close-popover')!.addEventListener('click', () => {
  sound.playClick();
  hideThrowPopover();
});

btnThrowInfo.addEventListener('click', () => {
  sound.playClick();
  hideThrowPopover();
  throwGuideModal.classList.remove('hidden');
});

document.getElementById('btn-close-throw-guide')!.addEventListener('click', () => {
  sound.playClick();
  throwGuideModal.classList.add('hidden');
});

document.getElementById('btn-throw-guide-ok')!.addEventListener('click', () => {
  sound.playClick();
  throwGuideModal.classList.add('hidden');
});

throwGuideModal.addEventListener('click', (e) => {
  if (e.target === throwGuideModal) throwGuideModal.classList.add('hidden');
});

btnOverview.addEventListener('click', () => {
  sound.playClick();
  overviewMode = !overviewMode;
  btnOverview.classList.toggle('active', overviewMode);
  if (overviewMode) {
    // Keep zoom centered on the current disc location
    focusOn(lie.x, lie.y, getOverviewZoom());
  } else {
    focusOn(lie.x, lie.y, getPlayZoom());
  }
});

btnRecenter.addEventListener('click', () => {
  sound.playClick();
  overviewMode = false;
  btnOverview.classList.remove('active');
  focusOn(lie.x, lie.y, getPlayZoom());
});

btnTheme.addEventListener('click', () => {
  sound.playClick();
  const nextIdx = (THEME_ORDER.indexOf(theme) + 1) % THEME_ORDER.length;
  applyTheme(THEME_ORDER[nextIdx], true);
});

btnSound.addEventListener('click', () => {
  const muted = sound.toggleMute();
  if (!muted) sound.playClick();
  updateHud();
  showToast(muted ? 'Sound muted' : 'Sound on', 1200);
});

btnMenu.addEventListener('click', () => {
  sound.playClick();
  menuModal.classList.remove('hidden');
});

document.getElementById('btn-close-menu')!.addEventListener('click', () => {
  sound.playClick();
  menuModal.classList.add('hidden');
});

document.getElementById('btn-open-campaign')!.addEventListener('click', () => {
  sound.playClick();
  menuModal.classList.add('hidden');
  levelSelect.refresh(getCampaignBestMap());
  levelSelect.open(currentLevel?.id, hasActiveLevel);
});

document.getElementById('btn-menu-throw-guide')!.addEventListener('click', () => {
  sound.playClick();
  menuModal.classList.add('hidden');
  throwGuideModal.classList.remove('hidden');
});

btnMap.addEventListener('click', () => {
  sound.playClick();
  levelSelect.refresh(getCampaignBestMap());
  levelSelect.open(currentLevel?.id, hasActiveLevel);
});

elCoursePill.addEventListener('click', () => {
  sound.playClick();
  levelSelect.refresh(getCampaignBestMap());
  levelSelect.open(currentLevel?.id, hasActiveLevel);
});

document.getElementById('btn-summary-map')!.addEventListener('click', () => {
  sound.playClick();
  hasActiveLevel = false;
  summaryModal.classList.add('hidden');
  levelSelect.refresh(getCampaignBestMap());
  levelSelect.open(currentLevel?.id, false);
});

document.getElementById('ls-btn-daily')!.addEventListener('click', () => {
  sound.playClick();
  loadCourse('daily');
});

document.getElementById('ls-btn-practice')!.addEventListener('click', () => {
  sound.playClick();
  loadCourse('practice', nextPracticeSeed());
});

document.getElementById('btn-restart-round')!.addEventListener('click', () => {
  sound.playClick();
  if (course.mode === 'campaign' && currentLevel) {
    loadCampaignLevel(currentLevel);
  } else {
    loadCourse(course.mode === 'daily' ? 'daily' : 'practice', course.seed);
  }
});

document.getElementById('btn-summary-practice')!.addEventListener('click', () => {
  sound.playClick();
  loadCourse('practice', nextPracticeSeed());
});

document.getElementById('btn-summary-replay')!.addEventListener('click', () => {
  sound.playClick();
  if (course.mode === 'campaign' && currentLevel) {
    loadCampaignLevel(currentLevel);
  } else {
    loadCourse(course.mode === 'daily' ? 'daily' : 'practice', course.seed);
  }
});

document.getElementById('btn-share-score')!.addEventListener('click', async () => {
  sound.playClick();
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(shareText);
      showToast('Scorecard copied!', 1800);
    } else {
      showToast('Scorecard ready above', 1800);
    }
  } catch {
    showToast('Scorecard ready above', 1800);
  }
});

menuModal.addEventListener('click', (e) => {
  if (e.target === menuModal) menuModal.classList.add('hidden');
});

// --- Canvas Resize ---
function resize(): void {
  const dpr = Math.min(2.5, window.devicePixelRatio || 1);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// --- Main Loop ---
let lastTime = performance.now();
function loop(now: number): void {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  const timeSec = now / 1000;

  if (activeDisc && activeDisc.inFlight) {
    const events = stepDiscPhysics(activeDisc, course, dt, particles);
    focusOn(activeDisc.pos.x, activeDisc.pos.y);

    if (events.treeKnock) sound.playTreeKnock();
    if (events.leafHit) sound.playLeafRustle();
    if (events.groundSkip) sound.playGroundSkip();
    if (events.basketSink) {
      handleBasketSink(events.basketSink.basketId);
    } else if (events.waterSplash) {
      handleWaterSplash();
    } else if (events.cameToRest) {
      handleCameToRest(events.cameToRest);
    }
  }

  for (const b of course.baskets) {
    if (Math.abs(b.chainSwing) > 0.001 || Math.abs(b.chainSwingVel) > 0.001) {
      const spring = -42 * b.chainSwing - 5.5 * b.chainSwingVel;
      b.chainSwingVel += spring * dt;
      b.chainSwing += b.chainSwingVel * dt;
    }
    if (b.sunk && b.vanishProgress < 1) {
      b.vanishProgress = Math.min(1, b.vanishProgress + dt / 0.85);
    }
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life += dt;
    if (p.life >= p.maxLife) {
      particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.vz -= (p.kind === 'leaf' ? 1.4 : 6.2) * dt;
    if (p.z < 0) p.z = 0;
  }

  const camLerp = Math.min(1, dt * 6.5);
  cam.x += (cam.targetX - cam.x) * camLerp;
  cam.y += (cam.targetY - cam.y) * camLerp;
  cam.zoom += (cam.targetZoom - cam.zoom) * camLerp;
  cam.yaw += (cam.targetYaw - cam.yaw) * Math.min(1, dt * 11);

  if (Math.abs(cam.yaw - lastCompassYaw) > 0.005 || Number.isNaN(lastCompassYaw)) {
    lastCompassYaw = cam.yaw;
    drawWindCompass(windCompassCanvas, course.wind, theme, cam.yaw);
  }

  if (!levelSelect.isOpen()) {
    renderer.updateWindRibbons(course.wind, dt);

    renderer.render(
      ctx,
      window.innerWidth,
      window.innerHeight,
      course,
      cam,
      theme,
      'mesh',
      'poly',
      timeSec,
      lie,
      activeDisc,
      aim,
      particles,
      DISCS[selectedDiscId].color,
    );
  }

  requestAnimationFrame(loop);
}

// Android hardware/gesture back button handler
(window as unknown as { __handleAndroidBack?: () => boolean }).__handleAndroidBack = () => {
  if (!throwGuideModal.classList.contains('hidden')) {
    throwGuideModal.classList.add('hidden');
    return true;
  }
  if (!menuModal.classList.contains('hidden')) {
    menuModal.classList.add('hidden');
    return true;
  }
  if (!summaryModal.classList.contains('hidden')) {
    hasActiveLevel = false;
    summaryModal.classList.add('hidden');
    levelSelect.refresh(getCampaignBestMap());
    levelSelect.open(currentLevel?.id, false);
    return true;
  }
  if (!levelSelect.isOpen()) {
    levelSelect.refresh(getCampaignBestMap());
    levelSelect.open(currentLevel?.id, hasActiveLevel);
    return true;
  }
  return false;
};

applyTheme(theme);
levelSelect.refresh(getCampaignBestMap());

const urlLevel = params.get('level');
const urlMap = params.get('map');
const urlDemo = params.get('demo');

if (urlLevel && LEVEL_BY_ID[urlLevel]) {
  loadCampaignLevel(LEVEL_BY_ID[urlLevel]);
} else if (params.get('summary') === '1' && LEVEL_BY_ID['park-4']) {
  loadCampaignLevel(LEVEL_BY_ID['park-4']);
} else {
  // Default home flow: open directly to Campaign Level Select until the player picks a level
  levelSelect.open(undefined, false);
}

if (params.get('overview') === '1') {
  const ovZ = getOverviewZoom() * 1.15;
  cam.x = cam.targetX = course.width * 0.5;
  cam.y = cam.targetY = course.height * 0.5;
  cam.zoom = cam.targetZoom = ovZ;
  elAimHint.classList.add('hidden');
}

if (params.get('summary') === '1') {
  const sampleStrokes = [2, 2, 1, 2, 2];
  totalStrokes = 0;
  course.baskets.forEach((b, idx) => {
    b.sunk = true;
    b.sinkOrder = idx + 1;
    b.strokesToSink = sampleStrokes[idx] ?? 2;
    totalStrokes += b.strokesToSink;
  });
  sunkCount = course.baskets.length;
  showRoundComplete(false);
}

if (urlMap === '1') {
  if (urlDemo === 'early') {
    levelSelect.refresh({ 'park-1': 5, 'park-2': 7 });
    levelSelect.open('park-4', false);
    levelSelect.setView(0, -100, 1.0);
  } else if (urlDemo === 'mid') {
    levelSelect.refresh({
      'park-1': 5,
      'park-2': 7,
      'park-3': 8,
      'park-4': 8,
      'park-5': 9,
      'park-6': 10,
      'island-1': 9,
      'island-2': 11,
      'mountain-1': 9,
      'mountain-2': 11,
      'valley-1': 10,
    });
    levelSelect.open('island-2', false);
    levelSelect.setView(0, -10, 0.56);
  } else if (urlDemo === 'full') {
    const allCleared: Record<string, number> = {};
    for (const l of CAMPAIGN_LEVELS) {
      allCleared[l.id] = Math.max(4, l.strokeLimit - 1);
    }
    levelSelect.refresh(allCleared);
    levelSelect.open('valley-5', false);
    levelSelect.setView(0, 75, 0.44);
  } else {
    levelSelect.open(currentLevel?.id, false);
  }
}

if (hasThrownOnce) elAimHint.classList.add('hidden');
void getDailyBest;
requestAnimationFrame(loop);
