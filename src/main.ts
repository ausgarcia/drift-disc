import { sound } from './audio';
import { generateCourse, getTerrainHeightAt } from './courseGen';
import { DISC_ORDER, DISCS } from './discs';
import { createThrownDisc, predictFlightArc, stepDiscPhysics, THROW_RELEASE_HEIGHT } from './physics';
import {
  AimState,
  Camera,
  drawWindCompass,
  GameRenderer,
  screenDeltaToWorldDelta,
  screenVecToWorldAngle,
  worldToScreen,
} from './renderer';
import { getTodayKey } from './rng';
import {
  getDailyBest,
  getTheme,
  nextPracticeSeed,
  recordDailyScore,
  setTheme,
} from './storage';
import {
  ActiveDisc,
  Course,
  DiscId,
  HandStyle,
  Particle,
  PropStyle,
  ReleaseAngle,
  TerrainStyle,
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
const elStrokeCount = document.getElementById('stroke-count')!;
const elToast = document.getElementById('toast')!;
const elAimHint = document.getElementById('aim-hint')!;
const elHandLabel = document.getElementById('hand-label')!;
const elDiscBag = document.getElementById('disc-bag')!;

const btnOverview = document.getElementById('btn-overview')!;
const btnRecenter = document.getElementById('btn-recenter')!;
const btnTheme = document.getElementById('btn-theme')!;
const btnSound = document.getElementById('btn-sound')!;
const btnMenu = document.getElementById('btn-menu')!;
const btnHand = document.getElementById('btn-hand')!;
const btnTerrainStyle = document.getElementById('btn-terrain-style')!;
const btnPropStyle = document.getElementById('btn-prop-style')!;
const btnThrowInfo = document.getElementById('btn-throw-info')!;

const menuModal = document.getElementById('menu-modal')!;
const throwGuideModal = document.getElementById('throw-guide-modal')!;
const summaryModal = document.getElementById('summary-modal')!;
const throwPopover = document.getElementById('throw-popover')!;
const elThrowPopoverTitle = document.getElementById('throw-popover-title')!;
const elThrowPopoverBadge = document.getElementById('throw-popover-badge')!;
const elThrowPopoverBody = document.getElementById('throw-popover-body')!;
const elSummaryBadge = document.getElementById('summary-badge')!;
const elSummaryScore = document.getElementById('summary-score')!;
const elSummarySub = document.getElementById('summary-sub')!;
const elSummaryBaskets = document.getElementById('summary-baskets')!;
const elSharePreview = document.getElementById('share-preview')!;

const renderer = new GameRenderer();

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

const TERRAIN_ORDER: TerrainStyle[] = ['mesh', 'blocks', 'hex', 'contour'];
const TERRAIN_LABELS: Record<TerrainStyle, string> = {
  blocks: 'Stepped Blocks',
  mesh: 'Low-Poly Angled Mesh',
  hex: 'Hexagonal Terraces',
  contour: 'Smooth Contours',
};

const PROP_ORDER: PropStyle[] = ['poly', 'sculpted', 'origami', 'voxel'];
const PROP_LABELS: Record<PropStyle, string> = {
  poly: 'Low-Poly 3D',
  sculpted: 'Sculpted 3D Clusters',
  origami: 'Origami 3D',
  voxel: '3D Voxel',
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
const urlTerrain = params.get('terrain') as TerrainStyle | null;
const urlProps = params.get('props') as PropStyle | null;
let theme: ThemeMode = urlStyle && THEME_ORDER.includes(urlStyle) ? urlStyle : getTheme();
let terrainStyle: TerrainStyle =
  urlTerrain && TERRAIN_ORDER.includes(urlTerrain) ? urlTerrain : 'mesh';
let propStyle: PropStyle =
  urlProps && PROP_ORDER.includes(urlProps) ? urlProps : 'poly';
let popoverTimer: number | null = null;
let course: Course = generateCourse('daily');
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
let lastPinchMidX = 0;
let lastPinchMidY = 0;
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
  return Math.max(0.42, Math.min(0.72, minDim / 920));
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

function loadCourse(mode: 'daily' | 'practice', seed?: number): void {
  if (pendingResetTimer !== null) {
    window.clearTimeout(pendingResetTimer);
    pendingResetTimer = null;
  }
  course = generateCourse(mode, seed);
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
  showToast(
    mode === 'daily'
      ? `Daily Island (${course.dateLabel}) • ${course.wind.mph} mph wind`
      : `Practice Island • ${course.wind.mph} mph wind`,
    2200,
  );
}

function updateHud(): void {
  elCourseMode.textContent = course.mode === 'daily' ? 'DAILY' : 'PRACTICE';
  elCourseDate.textContent = course.dateLabel;
  elWindSpeed.textContent = `${course.wind.mph} mph`;
  elStrokeCount.textContent = String(totalStrokes);
  elHandLabel.textContent = hand === 'backhand' ? 'Backhand' : 'Forehand';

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

function showRoundComplete(): void {
  const today = getTodayKey();
  const best =
    course.mode === 'daily'
      ? recordDailyScore(today.key, totalStrokes)
      : undefined;

  elSummaryBadge.textContent =
    course.mode === 'daily' ? `DAILY COMPLETE • ${course.dateLabel}` : 'ISLAND COMPLETE';
  elSummaryScore.textContent = `${totalStrokes} Throws`;
  elSummarySub.textContent =
    best !== undefined
      ? `Best today: ${best} throws`
      : `Wind ${course.wind.mph} mph • All 5 baskets sunk`;

  const ordered = [...course.baskets].sort((a, b) => a.sinkOrder - b.sinkOrder);
  elSummaryBaskets.innerHTML = '';
  for (const b of ordered) {
    const chip = document.createElement('div');
    chip.className = 'summary-chip';
    chip.style.borderColor = b.color;
    chip.textContent = `${b.emoji} ${b.strokesToSink}`;
    elSummaryBaskets.appendChild(chip);
  }

  shareText = buildShareScorecard();
  elSharePreview.textContent = shareText;
  summaryModal.classList.remove('hidden');
}

function handleBasketSink(basketId: number): void {
  const basket = course.baskets.find((b) => b.id === basketId);
  if (!basket || basket.sunk) return;

  sunkCount += 1;
  basket.sunk = true;
  basket.sinkOrder = sunkCount;
  basket.strokesToSink = strokesSinceLastSink;
  basket.chainSwingVel = 9.5;

  sound.playChains(sunkCount - 1);

  const label =
    strokesSinceLastSink === 1
      ? `ACE! ${basket.name} in 1!`
      : `Sunk ${basket.name} in ${strokesSinceLastSink}!`;
  showToast(label, 2200);
  strokesSinceLastSink = 0;

  const offsets: ReadonlyArray<[number, number]> = [
    [0.45, 0.45],
    [-0.45, 0.45],
    [0.45, -0.45],
    [-0.45, -0.45],
  ];
  let placed = false;
  for (const [ox, oy] of offsets) {
    const nx = basket.x + ox;
    const ny = basket.y + oy;
    const gz = getTerrainHeightAt(course, nx, ny);
    if (gz > 0) {
      lie = { x: nx, y: ny, z: gz };
      placed = true;
      break;
    }
  }
  if (!placed) {
    lie = { x: basket.x, y: basket.y, z: basket.z };
  }
  lastSafeLie = { ...lie };

  updateHud();

  if (pendingResetTimer !== null) window.clearTimeout(pendingResetTimer);
  pendingResetTimer = window.setTimeout(() => {
    pendingResetTimer = null;
    activeDisc = null;
    if (sunkCount >= course.baskets.length) {
      showRoundComplete();
    } else {
      focusOn(lie.x, lie.y, getPlayZoom());
    }
  }, 850);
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
    focusOn(lie.x, lie.y, getPlayZoom());
  }, 850);
}

function handleCameToRest(pos: Vec3): void {
  const gz = getTerrainHeightAt(course, pos.x, pos.y);
  lie = { x: pos.x, y: pos.y, z: gz };
  lastSafeLie = { ...lie };
  activeDisc = null;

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
  if (!menuModal.classList.contains('hidden') || !summaryModal.classList.contains('hidden')) {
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
    lastPinchMidX = (pts[0].x + pts[1].x) * 0.5;
    lastPinchMidY = (pts[0].y + pts[1].y) * 0.5;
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
    const midX = (pts[0].x + pts[1].x) * 0.5;
    const midY = (pts[0].y + pts[1].y) * 0.5;
    const ang = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);

    if (lastPinchDist > 10) {
      const scale = dist / lastPinchDist;
      cam.targetZoom = Math.max(0.42, Math.min(1.65, cam.targetZoom * scale));
    }

    const dAng = normalizeAngleDelta(ang - lastPinchAngle);
    if (Math.abs(dAng) < 0.4) {
      cam.targetYaw += dAng;
    }

    const dx = midX - lastPinchMidX;
    const dy = midY - lastPinchMidY;
    const worldDelta = screenDeltaToWorldDelta(dx, dy, cam);
    cam.targetX -= worldDelta.x;
    cam.targetY -= worldDelta.y;

    lastPinchDist = dist;
    lastPinchMidX = midX;
    lastPinchMidY = midY;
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
    activeDisc = createThrownDisc(lie, aim.aimAngle, aim.power, spec, hand, releaseAngle);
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
    cam.targetZoom = Math.max(0.42, Math.min(1.65, cam.targetZoom * factor));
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
  hand = hand === 'backhand' ? 'forehand' : 'backhand';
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
    focusOn(course.width * 0.5, course.height * 0.5, getOverviewZoom());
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

document.getElementById('btn-play-daily')!.addEventListener('click', () => {
  sound.playClick();
  loadCourse('daily');
});

document.getElementById('btn-play-practice')!.addEventListener('click', () => {
  sound.playClick();
  loadCourse('practice', nextPracticeSeed());
});

document.getElementById('btn-restart-round')!.addEventListener('click', () => {
  sound.playClick();
  loadCourse(course.mode, course.seed);
});

btnTerrainStyle.textContent = `Terrain: ${TERRAIN_LABELS[terrainStyle]}`;
btnTerrainStyle.addEventListener('click', () => {
  sound.playClick();
  const nextIdx = (TERRAIN_ORDER.indexOf(terrainStyle) + 1) % TERRAIN_ORDER.length;
  terrainStyle = TERRAIN_ORDER[nextIdx];
  btnTerrainStyle.textContent = `Terrain: ${TERRAIN_LABELS[terrainStyle]}`;
  showToast(`Terrain: ${TERRAIN_LABELS[terrainStyle]}`, 1600);
});

btnPropStyle.textContent = `Props: ${PROP_LABELS[propStyle]}`;
btnPropStyle.addEventListener('click', () => {
  sound.playClick();
  const nextIdx = (PROP_ORDER.indexOf(propStyle) + 1) % PROP_ORDER.length;
  propStyle = PROP_ORDER[nextIdx];
  btnPropStyle.textContent = `Props: ${PROP_LABELS[propStyle]}`;
  showToast(`Props: ${PROP_LABELS[propStyle]}`, 1600);
});

document.getElementById('btn-summary-practice')!.addEventListener('click', () => {
  sound.playClick();
  loadCourse('practice', nextPracticeSeed());
});

document.getElementById('btn-summary-replay')!.addEventListener('click', () => {
  sound.playClick();
  loadCourse(course.mode, course.seed);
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

  renderer.updateWindRibbons(course.wind, dt);

  renderer.render(
    ctx,
    window.innerWidth,
    window.innerHeight,
    course,
    cam,
    theme,
    terrainStyle,
    propStyle,
    timeSec,
    lie,
    activeDisc,
    aim,
    particles,
    DISCS[selectedDiscId].color,
  );

  requestAnimationFrame(loop);
}

applyTheme(theme);
loadCourse('daily');
if (hasThrownOnce) elAimHint.classList.add('hidden');
const bestToday = getDailyBest(getTodayKey().key);
if (bestToday !== undefined) {
  elCourseDate.textContent = `${course.dateLabel} • Best ${bestToday}`;
}
requestAnimationFrame(loop);
