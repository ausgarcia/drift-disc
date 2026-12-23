import { sound } from './audio';
import { generateCourse, getTerrainHeightAt } from './courseGen';
import { DISC_ORDER, DISCS } from './discs';
import { createThrownDisc, predictFlightArc, stepDiscPhysics } from './physics';
import {
  AimState,
  Camera,
  drawWindCompass,
  GameRenderer,
  screenVecToWorldAngle,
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

const menuModal = document.getElementById('menu-modal')!;
const summaryModal = document.getElementById('summary-modal')!;
const elSummaryBadge = document.getElementById('summary-badge')!;
const elSummaryScore = document.getElementById('summary-score')!;
const elSummarySub = document.getElementById('summary-sub')!;
const elSummaryBaskets = document.getElementById('summary-baskets')!;
const elSharePreview = document.getElementById('share-preview')!;

const renderer = new GameRenderer();

let theme: ThemeMode = getTheme();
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

const cam: Camera = {
  x: course.tee.x,
  y: course.tee.y,
  zoom: 1.05,
  targetX: course.tee.x,
  targetY: course.tee.y,
  targetZoom: 1.05,
};

const aim: AimState = {
  dragging: false,
  aimAngle: 0,
  power: 0,
  previewPoints: [],
};

// Pointer tracking for slingshot drag & 2-finger pan/pinch
const activePointers = new Map<number, { x: number; y: number }>();
let dragPointerId: number | null = null;
let dragStartX = 0;
let dragStartY = 0;
let lastPinchDist = 0;
let lastPinchMidX = 0;
let lastPinchMidY = 0;

function applyTheme(next: ThemeMode): void {
  theme = next;
  document.documentElement.setAttribute('data-theme', theme);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', theme === 'dusk' ? '#101726' : '#8cc7d8');
  }
  setTheme(theme);
  drawWindCompass(windCompassCanvas, course.wind, theme);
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
  focusOn(lie.x, lie.y, z);

  updateHud();
  drawWindCompass(windCompassCanvas, course.wind, theme);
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

  // Render 5 basket indicator dots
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

  // Render disc bag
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

  // Update release angle active state
  document.querySelectorAll<HTMLButtonElement>('.angle-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.angle === releaseAngle);
  });

  // Update sound icon opacity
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

  // Move next lie to a clean spot right beside the basket so next throw clears the pole
  const nextX = basket.x + 0.45;
  const nextY = basket.y + 0.45;
  const gz = getTerrainHeightAt(course, nextX, nextY);
  if (gz > 0) {
    lie = { x: nextX, y: nextY, z: gz };
  } else {
    lie = { x: basket.x, y: basket.y, z: basket.z };
  }
  lastSafeLie = { ...lie };

  updateHud();

  pendingResetTimer = window.setTimeout(() => {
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

  pendingResetTimer = window.setTimeout(() => {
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

  // Auto-select putter when close to an unsunk basket for cozy flow
  const nearBasket = course.baskets.some(
    (b) => !b.sunk && Math.hypot(b.x - lie.x, b.y - lie.y) < 3.4,
  );
  if (nearBasket && selectedDiscId === 'driver') {
    selectedDiscId = 'putter';
    updateHud();
  }
  focusOn(lie.x, lie.y, getPlayZoom());
}

// --- Input handling (Slingshot drag + 2-finger pinch/pan) ---
canvas.addEventListener('pointerdown', (e) => {
  if (!menuModal.classList.contains('hidden') || !summaryModal.classList.contains('hidden')) {
    return;
  }
  canvas.setPointerCapture(e.pointerId);
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (activePointers.size === 2) {
    // Cancel slingshot aim and start 2-finger pinch/pan
    dragPointerId = null;
    aim.dragging = false;
    aim.previewPoints = [];
    const pts = [...activePointers.values()];
    lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    lastPinchMidX = (pts[0].x + pts[1].x) * 0.5;
    lastPinchMidY = (pts[0].y + pts[1].y) * 0.5;
    return;
  }

  if (activeDisc?.inFlight || pendingResetTimer !== null) return;

  if (overviewMode) {
    overviewMode = false;
    btnOverview.classList.remove('active');
    focusOn(lie.x, lie.y, getPlayZoom());
  }

  dragPointerId = e.pointerId;
  dragStartX = e.clientX;
  dragStartY = e.clientY;
  aim.dragging = false;
  aim.power = 0;
  aim.previewPoints = [];
});

canvas.addEventListener('pointermove', (e) => {
  if (!activePointers.has(e.pointerId)) return;
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (activePointers.size === 2) {
    const pts = [...activePointers.values()];
    const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    const midX = (pts[0].x + pts[1].x) * 0.5;
    const midY = (pts[0].y + pts[1].y) * 0.5;

    if (lastPinchDist > 10) {
      const scale = dist / lastPinchDist;
      cam.targetZoom = Math.max(0.42, Math.min(1.65, cam.targetZoom * scale));
    }
    const dx = midX - lastPinchMidX;
    const dy = midY - lastPinchMidY;
    // Pan in isometric world space
    const panScale = 1 / (26 * cam.zoom);
    cam.targetX -= (dx * 0.5 + dy) * panScale;
    cam.targetY -= (dy - dx * 0.5) * panScale;

    lastPinchDist = dist;
    lastPinchMidX = midX;
    lastPinchMidY = midY;
    return;
  }

  if (e.pointerId !== dragPointerId) return;
  const pullX = e.clientX - dragStartX;
  const pullY = e.clientY - dragStartY;
  const pullDist = Math.hypot(pullX, pullY);

  if (pullDist < 16) {
    aim.dragging = false;
    aim.previewPoints = [];
    return;
  }

  aim.dragging = true;
  // Slingshot: pull back to throw forward
  aim.aimAngle = screenVecToWorldAngle(-pullX, -pullY);
  aim.power = Math.min(1, (pullDist - 14) / 155);
  aim.previewPoints = predictFlightArc(
    lie,
    aim.aimAngle,
    aim.power,
    DISCS[selectedDiscId],
    hand,
    releaseAngle,
    course,
  );
});

function releasePointer(e: PointerEvent): void {
  activePointers.delete(e.pointerId);
  if (e.pointerId !== dragPointerId) return;
  dragPointerId = null;

  if (aim.dragging && aim.power >= 0.08 && !activeDisc?.inFlight) {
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
  aim.previewPoints = [];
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

// --- UI Button Bindings ---
btnHand.addEventListener('click', () => {
  hand = hand === 'backhand' ? 'forehand' : 'backhand';
  sound.playClick();
  updateHud();
});

document.querySelectorAll<HTMLButtonElement>('.angle-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const next = btn.dataset.angle as ReleaseAngle;
    if (!next) return;
    releaseAngle = next;
    sound.playClick();
    updateHud();
  });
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
  applyTheme(theme === 'dusk' ? 'morning' : 'dusk');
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

// Close modal on backdrop tap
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

  // Update disc physics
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

  // Update basket chain spring animation
  for (const b of course.baskets) {
    if (Math.abs(b.chainSwing) > 0.001 || Math.abs(b.chainSwingVel) > 0.001) {
      const spring = -42 * b.chainSwing - 5.5 * b.chainSwingVel;
      b.chainSwingVel += spring * dt;
      b.chainSwing += b.chainSwingVel * dt;
    }
  }

  // Update particles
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

  // Smooth camera lerp
  const camLerp = Math.min(1, dt * 6.5);
  cam.x += (cam.targetX - cam.x) * camLerp;
  cam.y += (cam.targetY - cam.y) * camLerp;
  cam.zoom += (cam.targetZoom - cam.zoom) * camLerp;

  // Update ambient wind ribbons
  renderer.updateWindRibbons(course.wind, dt);

  // Render scene
  renderer.render(
    ctx,
    window.innerWidth,
    window.innerHeight,
    course,
    cam,
    theme,
    timeSec,
    lie,
    activeDisc,
    aim,
    particles,
    DISCS[selectedDiscId].color,
  );

  requestAnimationFrame(loop);
}

// Initialize
applyTheme(theme);
loadCourse('daily');
if (hasThrownOnce) elAimHint.classList.add('hidden');
const bestToday = getDailyBest(getTodayKey().key);
if (bestToday !== undefined) {
  elCourseDate.textContent = `${course.dateLabel} • Best ${bestToday}`;
}
requestAnimationFrame(loop);
