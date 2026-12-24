import { ThemeMode } from './types';

interface StoredState {
  theme: ThemeMode;
  muted: boolean;
  dailyBest: Record<string, number>;
  practiceCount: number;
  campaignBest: Record<string, number>;
}

const STORAGE_KEY = 'drift_disc_v1';

const DEFAULT_STATE: StoredState = {
  theme: 'dusk',
  muted: false,
  dailyBest: {},
  practiceCount: 0,
  campaignBest: {},
};

const VALID_THEMES: ReadonlyArray<ThemeMode> = ['dusk', 'autumn', 'sakura', 'alpine', 'morning'];

function load(): StoredState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STATE };
    const parsed = JSON.parse(raw) as Partial<StoredState>;
    return {
      theme: VALID_THEMES.includes(parsed.theme as ThemeMode) ? (parsed.theme as ThemeMode) : 'dusk',
      muted: Boolean(parsed.muted),
      dailyBest: parsed.dailyBest ?? {},
      practiceCount: parsed.practiceCount ?? 0,
      campaignBest: parsed.campaignBest ?? {},
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

function save(state: StoredState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function getTheme(): ThemeMode {
  return load().theme;
}

export function setTheme(theme: ThemeMode): void {
  const s = load();
  s.theme = theme;
  save(s);
}

export function isMuted(): boolean {
  return load().muted;
}

export function setMuted(muted: boolean): void {
  const s = load();
  s.muted = muted;
  save(s);
}

export function recordDailyScore(dateKey: string, strokes: number): number {
  const s = load();
  const prev = s.dailyBest[dateKey];
  const best = prev === undefined ? strokes : Math.min(prev, strokes);
  s.dailyBest[dateKey] = best;
  save(s);
  return best;
}

export function getDailyBest(dateKey: string): number | undefined {
  return load().dailyBest[dateKey];
}

export function nextPracticeSeed(): number {
  const s = load();
  s.practiceCount += 1;
  save(s);
  return ((Date.now() ^ (s.practiceCount * 2654435761)) >>> 0) || 4242;
}

export function getCampaignBestMap(): Record<string, number> {
  return { ...load().campaignBest };
}

export function recordCampaignScore(levelId: string, strokes: number): number {
  const s = load();
  const prev = s.campaignBest[levelId];
  const best = prev === undefined ? strokes : Math.min(prev, strokes);
  s.campaignBest[levelId] = best;
  save(s);
  return best;
}

export function setCampaignBestMap(map: Record<string, number>): void {
  const s = load();
  s.campaignBest = { ...map };
  save(s);
}
