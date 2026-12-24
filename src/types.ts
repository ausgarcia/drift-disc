export type ThemeMode = 'dusk' | 'autumn' | 'sakura' | 'alpine' | 'morning';

export type TerrainStyle = 'blocks' | 'mesh' | 'hex' | 'contour';

export type PropStyle = 'poly' | 'sculpted' | 'origami' | 'voxel';

export type DiscId = 'driver' | 'midrange' | 'putter';

export type HandStyle = 'backhand' | 'forehand' | 'tomahawk';

export type ReleaseAngle = 'hyzer' | 'flat' | 'anhyzer';

export type TileType = 'water' | 'sand' | 'fairway' | 'rough' | 'tee' | 'green';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface DiscSpec {
  id: DiscId;
  name: string;
  shortName: string;
  color: string;
  rimColor: string;
  /** Standard 4-number disc golf rating [speed, glide, turn, fade] */
  flightNumbers: [number, number, number, number];
  /** Max launch speed in world units/sec */
  maxSpeed: number;
  /** Vertical launch pitch factor */
  launchLift: number;
  /** Aerodynamic glide (counteracts gravity while moving fast) */
  glide: number;
  /** High-speed turn coefficient (negative = turns right on RHBH) */
  turn: number;
  /** Low-speed fade coefficient (positive = fades left on RHBH) */
  fade: number;
  /** Air drag coefficient */
  drag: number;
  /** Sensitivity to wind */
  windSensitivity: number;
  /** Ground slide/skip friction */
  groundFriction: number;
  /** Basket chain catch radius multiplier */
  chainCatchBonus: number;
}

export interface TerrainCell {
  type: TileType;
  /** Elevation tier: 0 = water, 1 = shore/low, 2 = mid, 3 = high, 4 = summit */
  elevation: number;
}

export interface TreeProp {
  x: number;
  y: number;
  z: number;
  kind: 'pine' | 'birch' | 'bush';
  height: number;
  canopyRadius: number;
  trunkRadius: number;
  swayPhase: number;
  tint: number;
}

export interface RockProp {
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
}

export interface Basket {
  id: number;
  name: string;
  color: string;
  emoji: string;
  x: number;
  y: number;
  z: number;
  sunk: boolean;
  strokesToSink: number;
  sinkOrder: number;
  chainSwing: number;
  chainSwingVel: number;
  /** 0 = standing, animates 0 -> 1 as sunk basket spins & retracts into the ground */
  vanishProgress: number;
}

export interface WindState {
  /** World-space wind vector (units/sec) */
  vx: number;
  vy: number;
  /** Speed in mph (display) */
  mph: number;
  /** Direction angle in radians (direction wind blows TOWARD in world XY) */
  angle: number;
}

export interface Course {
  id: string;
  mode: 'daily' | 'practice' | 'campaign';
  levelId?: string;
  zoneName?: string;
  strokeLimit?: number;
  archetype: string;
  dateLabel: string;
  seed: number;
  width: number;
  height: number;
  cells: TerrainCell[][];
  /** Smooth (height+1) x (width+1) vertex heightfield matching the low-poly mesh */
  vertexHeights: number[][];
  tee: Vec3;
  baskets: Basket[];
  trees: TreeProp[];
  rocks: RockProp[];
  wind: WindState;
  par: number;
}

export interface ActiveDisc {
  pos: Vec3;
  vel: Vec3;
  spin: number;
  /** Current bank angle in radians (+ = hyzer tilt for RHBH) */
  bank: number;
  disc: DiscSpec;
  hand: HandStyle;
  releaseAngle: ReleaseAngle;
  inFlight: boolean;
  groundBounces: number;
  slideTime: number;
  flightTime: number;
  trail: Vec3[];
  hitWater: boolean;
  sunkBasketId: number | null;
}

export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: 'leaf' | 'splash' | 'sparkle' | 'dust';
}

export interface WindRibbon {
  x: number;
  y: number;
  z: number;
  length: number;
  phase: number;
  speedMult: number;
  alpha: number;
}
