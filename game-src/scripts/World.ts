export const ROUND_SECONDS = 180;
export const MAX_DIAMETER = 22.5;
export const LIMIT = 75;
// Layout data and geometry are authored in the same coordinate space.
export const LAYOUT_LIMIT = 100;
export const MAP_SCALE = LIMIT / LAYOUT_LIMIT;
export const GROUND_SPAN = (LIMIT + 14) * 2;
export const START_X = -9 * MAP_SCALE;
export const START_Z = 9 * MAP_SCALE;
const START_RADIUS = .75;
const RADIUS_SQUARED_PER_MASS = .085;
const MAX_RADIUS = MAX_DIAMETER / 2;
const MASS_AT_MAX_SIZE = Math.ceil((MAX_RADIUS ** 2 - START_RADIUS ** 2) / RADIUS_SQUARED_PER_MASS);
const CELL = 4;
const HINT_SECONDS = 1.1;
const CELLS = Math.ceil((LIMIT + CELL) / CELL) * 2;

export const types = {
  parcel: { label: '快递包裹', diameter: .8, mass: 1, width: .47, length: .39, height: .27, duration: .24 },
  cone: { label: '路锥', diameter: 0.9, mass: 1, width: .36, length: .36, height: .52, duration: .24 },
  box: { label: '纸箱', diameter: 0.9, mass: 1, width: .50, length: .49, height: .43, duration: .26 },
  flowerpot: { label: '盆栽', diameter: 1.05, mass: 1, width: .39, length: .39, height: .65, duration: .26 },
  bin: { label: '垃圾桶', diameter: 1.2, mass: 2, width: .57, length: .58, height: .77, duration: .31 },
  bollard: { label: '路桩', diameter: 1.1, mass: 1, width: .32, length: .32, height: .78, duration: .25 },
  crate: { label: '木货箱', diameter: 1.3, mass: 2, width: .78, length: .70, height: .55, duration: .28 },
  person: { label: '行人', diameter: 1.4, mass: 3, width: .42, length: .38, height: 1.20, duration: .29 },
  recyclingBin: { label: '回收箱', diameter: 1.4, mass: 3, width: .63, length: .53, height: .90, duration: .31 },
  barrel: { label: '货运桶', diameter: 1.5, mass: 3, width: .66, length: .66, height: .88, duration: .32 },
  shoppingCart: { label: '购物车', diameter: 1.65, mass: 3, width: .58, length: .91, height: .91, duration: .33 },
  bench: { label: '长椅', diameter: 1.7, mass: 3, width: 1.34, length: .60, height: .75, duration: .34 },
  trafficLight: { label: '红绿灯', diameter: 1.8, mass: 4, width: .34, length: .31, height: 2.17, duration: .34 },
  parkingSign: { label: '停车指示牌', diameter: 1.8, mass: 3, width: .78, length: .33, height: 1.68, duration: .32 },
  scooter: { label: '滑板车', diameter: 1.85, mass: 4, width: .42, length: 1.06, height: 1.08, duration: .34 },
  trafficBarrier: { label: '路障', diameter: 1.9, mass: 4, width: 1.36, length: .43, height: .64, duration: .34 },
  lamp: { label: '路灯', diameter: 2, mass: 4, width: .30, length: .68, height: 2.68, duration: .37 },
  planter: { label: '花箱', diameter: 2.2, mass: 5, width: 1.43, length: .88, height: .74, duration: .36 },
  fuelPump: { label: '加油机', diameter: 2.2, mass: 5, width: .84, length: .66, height: 1.57, duration: .35 },
  bicycle: { label: '自行车', diameter: 2.3, mass: 5, width: .53, length: 1.72, height: 1.14, duration: .37 },
  stall: { label: '早餐摊', diameter: 2.4, mass: 6, width: 1.52, length: .96, height: 1.72, duration: .38 },
  tree: { label: '树', diameter: 2.6, mass: 6, width: 1.81, length: 1.81, height: 2.15, duration: .40 },
  picnicTable: { label: '野餐桌', diameter: 2.8, mass: 7, width: 1.68, length: 1.48, height: .79, duration: .38 },
  car: { label: '轿车', diameter: 3, mass: 8, width: 1.39, length: 2.68, height: 1.12, duration: .38 },
  swing: { label: '秋千架', diameter: 3.4, mass: 10, width: 2.66, length: 1.16, height: 1.83, duration: .44 },
  slide: { label: '滑梯', diameter: 3.5, mass: 11, width: 1.28, length: 2.52, height: 1.69, duration: .43 },
  basketballHoop: { label: '篮球架', diameter: 3.6, mass: 11, width: 1.61, length: 1.35, height: 2.99, duration: .44 },
  marketStall: { label: '集市摊棚', diameter: 3.7, mass: 12, width: 2.35, length: 1.48, height: 1.99, duration: .44 },
  shelter: { label: '公交候车亭', diameter: 3.8, mass: 12, width: .73, length: 3.48, height: 1.48, duration: .45 },
  monument: { label: '广场雕塑', diameter: 4, mass: 12, width: 1.84, length: 1.84, height: 2.84, duration: .46 },
  greenhouse: { label: '苗圃温室', diameter: 4.3, mass: 14, width: 2.83, length: 3.26, height: 2.12, duration: .46 },
  fountain: { label: '喷泉', diameter: 4.6, mass: 16, width: 3.08, length: 3.08, height: 1.56, duration: .46 },
  gazebo: { label: '凉亭', diameter: 4.8, mass: 19, width: 3.12, length: 3.02, height: 2.85, duration: .48 },
  fuelCanopy: { label: '加油棚', diameter: 4.9, mass: 16, width: 4.65, length: 2.28, height: 2.62, duration: .48 },
  container: { label: '集装箱', diameter: 4.9, mass: 20, width: 2.22, length: 3.64, height: 1.84, duration: .48 },
  bus: { label: '公交车', diameter: 5, mass: 18, width: 1.68, length: 4.64, height: 1.70, duration: .49 },
  van: { label: '送货车', diameter: 5.5, mass: 24, width: 1.84, length: 4.20, height: 2.28, duration: .50 },
  shop: { label: '商铺', diameter: 7.2, mass: 45, width: 4.3, length: 3.9, height: 3.65, duration: .54 },
  apartment: { label: '住宅楼', diameter: 8.4, mass: 57, width: 4.60, length: 4.50, height: 5.15, duration: .55 },
  block: { label: '写字楼', diameter: 10, mass: 85, width: 6.4, length: 6.1, height: 6.85, duration: .58 },
  tower: { label: '地标大楼', diameter: 12.5, mass: 150, width: 7.9, length: 7.3, height: 10.4, duration: .60 },
  townHall: { label: '镇政府', diameter: 15.5, mass: 220, width: 8.96, length: 6.90, height: 6.88, duration: .60 },
  clockExchange: { label: '琥珀钟楼', diameter: 19.2, mass: 360, width: 11.8, length: 9.5, height: 18.2, duration: 1.02 },
};

export type Kind = keyof typeof types;
export type Phase = 'ready' | 'running' | 'paused' | 'settling' | 'results';
export type JourneyLeg = { x: number; z: number; dx: number; dz: number; length: number; yaw: number };
export type Route = { x: number; z: number; length: number; yaw: number; speed: number; offset: number;
  guideway?: readonly Spawn[]; journey?: { startsAt: number; legs: readonly JourneyLeg[]; announcement?: string; park?: boolean } };
export type TargetForm = { label: string; diameter: number; mass: number; width: number;
  length: number; height: number; duration: number };
export type SceneryShape = 'seed' | 'flower' | 'rock' | 'crate' | 'mushroom' | 'grass' | 'log' | 'crystal' |
  'tree' | 'pine' | 'cactus' | 'tent' | 'hut' | 'windmill' | 'barn' | 'pyramid' | 'arch' | 'pillar' |
  'ship' | 'tower' | 'hover' | 'rocket' | 'silo' | 'dome' | 'shrine' | 'antenna' | 'totem' |
  'stall' | 'tractor' | 'lantern' | 'drum' | 'snowman' |
  'basket' | 'pot' | 'rug' | 'fence' | 'trough' | 'animal' | 'wagon' | 'bench' | 'well' | 'palm' |
  'flag' | 'lodge' | 'cottage' | 'hall' | 'bridge' | 'waterwheel' | 'lighthouse' | 'fort' |
  'hangar' | 'factory' | 'crane' | 'marketHall' | 'greenhouse' | 'panels' | 'satellite' | 'capsule' |
  'tank' | 'generator' | 'gate' | 'obelisk' | 'fountain' | 'statue' | 'pergola' | 'brazier' |
  'tram' | 'sign' | 'pipe' | 'shrub' | 'platform' | 'raft' |
  'robot' | 'motorbike' | 'droneDock' | 'workshop' | 'locker' | 'turnstile' | 'hologram' | 'office' |
  'headquarters' | 'cargo' | 'forklift' | 'pumpStation' | 'gantry' | 'growRack' |
  'railPier' | 'railGuideway' | 'railTrain' | 'clinic' | 'cornerStore' | 'railStop' |
  'camel' | 'desertBazaar' | 'adobeHouse' | 'mesa' | 'saltRack' | 'saltMound' |
  'rockTemple' | 'aqueduct' | 'fossil' | 'desertBridge' |
  'fruitTree' | 'farmStand' | 'farmhouse' | 'chicken' | 'cow' | 'dairyBarn' | 'packingShed' |
  'coldStore' | 'millComplex' | 'hive' | 'fish' | 'fishPen' | 'farmBridge' |
  'pony' | 'pastureArena' | 'canopyTower' | 'harborDrydock' | 'poleGauge' |
  'auroraStation' | 'thermalPlant' | 'orbitalDome' | 'mosaicWall' | 'amphitheater' |
  'windGate' | 'canopyLibrary' | 'sunObelisk' | 'neonRing' | 'compassBeacon' |
  'glacierSpire' | 'calderaForge' | 'harvestMill' | 'deepSpaceDish' | 'tripleArch' |
  'grainTruck' | 'loadingRamp' | 'feedStack' | 'deliveryRover' | 'salvageTug' | 'curlingStone' | 'snowSled' |
  'mechanismPad' | 'mechanismKey' | 'mechanismSlab' | 'mechanismPool';
export type Scenery = TargetForm & { id: string; shape: SceneryShape;
  main: number; accent: number; vehicle?: boolean };
export type Spawn = { x: number; z: number; yaw: number; color: number; route?: Route; decorative?: boolean;
  repeatedProp?: boolean } &
  ({ kind: Kind } | { kind: 'scenery'; scenery: Scenery });

export type InteractionPoint = readonly [x: number, z: number];
export type InteractionMotion = {
  to: InteractionPoint; seconds: number; fromY?: number; toY?: number; pitch?: number; turn?: number;
  arc?: number; faceTravel?: boolean; vanish?: boolean;
};
export type InteractionStage = {
  spawn: Spawn; hidden?: boolean; choice?: number; delay?: number; motion?: InteractionMotion; route?: Route;
};
export type MapInteraction = {
  name: string; x: number; z: number; accent: number; hint: string; notice: string;
  mode: 'any' | 'all' | 'hold'; controls: readonly Spawn[]; stages: readonly InteractionStage[]; deadline?: number;
  // Thin, X-aligned panels that the hole's center cannot cross.
  barriers?: readonly Spawn[];
};

type FallStyle = 'standard' | 'tower' | 'train' | 'theatre' | 'heavy';
const LANDMARK_FALLS: Partial<Record<SceneryShape, FallStyle>> = {
  headquarters: 'tower', canopyTower: 'tower', rockTemple: 'tower',
  railTrain: 'train',
  amphitheater: 'theatre', pastureArena: 'theatre', harborDrydock: 'theatre',
  millComplex: 'heavy', auroraStation: 'heavy', thermalPlant: 'heavy', orbitalDome: 'heavy',
  windGate: 'theatre', canopyLibrary: 'heavy', sunObelisk: 'tower', neonRing: 'tower',
  compassBeacon: 'tower', glacierSpire: 'tower', calderaForge: 'heavy', harvestMill: 'tower',
  deepSpaceDish: 'theatre', tripleArch: 'theatre',
};

export const milestones: Kind[] = ['car', 'bus', 'shop', 'apartment', 'block', 'tower', 'townHall', 'clockExchange'];
export const radiusFor = (mass: number) => Math.min(MAX_RADIUS, Math.sqrt(START_RADIUS ** 2 + RADIUS_SQUARED_PER_MASS * mass));
export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export class Target {
  readonly spawn: Spawn;
  readonly form: TargetForm;
  readonly vehicle: boolean;
  readonly fallStyle: FallStyle;
  readonly pivotY: number;
  readonly footprintRadius: number;
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  pitch = 0;
  roll = 0;
  state: 'standing' | 'falling' | 'gone' = 'standing';
  present = true;
  cell = -1;
  stamp = 0;
  fallAge = 0;
  fallX = 0;
  fallZ = 0;
  startX = 0;
  startZ = 0;
  startPitch = 0;
  startRoll = 0;
  tipPitch = 0;
  tipRoll = 0;
  private startY = 0;
  private supportPitch = 0;
  private supportRoll = 0;
  private supportDrop = 0;
  private routeDistance = 0;
  private routeDirection = 1;
  initiallyHidden = false;
  scripted = false;
  routeOverride?: Route;
  interactionBounds?: readonly InteractionPoint[];

  get route() { return this.routeOverride ?? this.spawn.route; }
  get hasSupportTilt() { return this.supportPitch !== 0 || this.supportRoll !== 0; }
  get visualPitch() { return this.pitch + this.supportPitch; }
  get visualRoll() { return this.roll + this.supportRoll; }
  get visualY() { return this.y - this.supportDrop; }

  constructor(spawn: Spawn, footprintScale = 1) {
    this.spawn = spawn;
    const form = spawn.kind === 'scenery' ? spawn.scenery : types[spawn.kind];
    this.form = footprintScale === 1 ? form :
      { ...form, width: form.width * footprintScale, length: form.length * footprintScale };
    this.footprintRadius = Math.hypot(this.form.width, this.form.length) * .5;
    this.vehicle = spawn.kind === 'scenery' ? !!spawn.scenery.vehicle
      : spawn.kind === 'car' || spawn.kind === 'bus' || spawn.kind === 'van';
    this.fallStyle = spawn.kind === 'scenery' ? LANDMARK_FALLS[spawn.scenery.shape] ?? 'standard' :
      spawn.kind === 'tower' || spawn.kind === 'clockExchange' ? 'tower' : 'standard';
    this.pivotY = this.fallStyle === 'train' ? this.form.height * .85 : 0;
    this.reset();
  }

  reset() {
    this.x = this.spawn.x;
    this.z = this.spawn.z;
    this.y = this.pitch = this.roll = this.fallAge = 0;
    this.supportPitch = this.supportRoll = this.supportDrop = 0;
    this.yaw = this.spawn.yaw;
    this.cell = -1;
    this.stamp = 0;
    this.state = 'standing';
    this.scripted = this.initiallyHidden;
    this.routeOverride = undefined;
    this.present = !this.initiallyHidden && !this.spawn.route?.journey;
  }

  moveOnRoute(time: number) {
    const route = this.route;
    if (!route) return;
    if (route.journey) {
      let distance = (time-route.journey.startsAt)*route.speed;
      this.present = distance >= 0 && (distance < route.length || !!route.journey.park);
      if (!this.present) return;
      const { legs } = route.journey;
      distance = Math.min(distance,route.length);
      for (const leg of legs) {
        if (distance < leg.length || leg === legs[legs.length-1]) {
          distance = Math.min(distance,leg.length);
          this.x = leg.x + leg.dx*distance;
          this.z = leg.z + leg.dz*distance;
          this.yaw = leg.yaw;
          return;
        }
        distance -= leg.length;
      }
      return;
    }
    const travel = (time * route.speed + route.offset) % (2 * route.length);
    const forward = travel <= route.length;
    this.routeDistance = forward ? travel : 2 * route.length - travel;
    this.routeDirection = forward ? 1 : -1;
    this.placeOnRoute(route);
  }

  moveOnGuideway(route: Route, sections: readonly Target[], dt: number) {
    const span = route.length / sections.length;
    const section = Math.min(sections.length - 1, Math.floor(this.routeDistance / span));
    let first = section, last = section;
    while (first > 0 && sections[first-1].state === 'standing') first--;
    while (last < sections.length-1 && sections[last+1].state === 'standing') last++;
    const halfTrain = this.form.length / 2;
    const low = first * span + halfTrain, high = (last + 1) * span - halfTrain;
    const next = this.routeDistance + this.routeDirection * route.speed * dt;
    this.routeDistance = clamp(next, low, high);
    if (next < low || next > high) this.routeDirection *= -1;
    this.placeOnRoute(route);
  }

  private placeOnRoute(route: Route) {
    this.x = route.x + Math.sin(route.yaw) * this.routeDistance;
    this.z = route.z + Math.cos(route.yaw) * this.routeDistance;
    this.yaw = route.yaw + (this.routeDirection > 0 ? 0 : Math.PI);
  }

  applySupport(dx: number, dz: number, radius: number, blend: number) {
    if (Math.abs(this.y) > .05) return false;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const side = dx * cos - dz * sin, front = dx * sin + dz * cos;
    const halfWidth = this.form.width * .5, halfLength = this.form.length * .5;
    const gapX = Math.max(0, Math.abs(side) - halfWidth);
    const gapZ = Math.max(0, Math.abs(front) - halfLength);
    const radiusSquared = radius * radius;
    if (gapX * gapX + gapZ * gapZ >= radiusSquared) return false;

    // The remaining edges support the building. A centered hole can leave them balanced.
    const pitch = lostEdge(front - halfLength, side, halfWidth, radiusSquared) -
      lostEdge(front + halfLength, side, halfWidth, radiusSquared);
    const roll = lostEdge(side + halfWidth, front, halfLength, radiusSquared) -
      lostEdge(side - halfWidth, front, halfLength, radiusSquared);
    this.updateSupport(pitch * .65, roll * .65, blend);
    return true;
  }

  updateSupport(pitch: number, roll: number, blend: number) {
    this.supportPitch += (pitch - this.supportPitch) * blend;
    this.supportRoll += (roll - this.supportRoll) * blend;
    if (pitch === 0 && roll === 0 && Math.abs(this.supportPitch) + Math.abs(this.supportRoll) < .002) {
      this.supportPitch = this.supportRoll = 0;
    }
    this.supportDrop = (this.form.length * Math.abs(Math.sin(this.supportPitch)) +
      this.form.width * Math.abs(Math.sin(this.supportRoll))) * .5;
  }

  private tipToward(x: number, z: number) {
    const dx = x - this.x;
    const dz = z - this.z;
    const right = dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw);
    const forward = dz * Math.cos(this.yaw) + dx * Math.sin(this.yaw);
    if (this.form.mass >= 45) {
      const distance = Math.max(.04, Math.hypot(dx, dz));
      this.tipPitch = .31 * forward / distance;
      this.tipRoll = -.31 * right / distance;
      return;
    }
    this.tipPitch = (this.vehicle ? 1.31 : .88) * Math.sign(forward);
    this.tipRoll = clamp(-right / this.form.width, -.6, .6) * (this.vehicle ? .44 : 1.2);
  }

  startFall(holeX: number, holeZ: number, radius: number) {
    this.state = 'falling';
    this.startX = this.x;
    this.startY = this.visualY;
    this.startZ = this.z;
    this.startPitch = this.visualPitch;
    this.startRoll = this.visualRoll;
    this.y = this.startY;
    this.pitch = this.startPitch;
    this.roll = this.startRoll;
    this.supportPitch = this.supportRoll = this.supportDrop = 0;
    const dx = this.x - holeX;
    const dz = this.z - holeZ;
    const distance = Math.hypot(dx, dz);
    // Leave room for the footprint while keeping the entry on the contact side.
    // A target that was already inside drops locally instead of sliding outward.
    const inset = Math.min(radius * .38, Math.min(this.form.width, this.form.length) * .52);
    const entryScale = distance ? Math.min(1, (radius - inset) / distance) : 1;
    this.fallX = holeX + dx * entryScale;
    this.fallZ = holeZ + dz * entryScale;
    this.tipToward(holeX, holeZ);
    if (this.fallStyle !== 'standard') {
      const right = -dx * Math.cos(this.yaw) + dz * Math.sin(this.yaw);
      const forward = -dz * Math.cos(this.yaw) - dx * Math.sin(this.yaw);
      const [side, ahead] = distance > .04 ? [right / distance, forward / distance] : [0, 1];
      if (this.fallStyle === 'train') {
        this.tipPitch = (ahead < -.15 ? -1 : 1) * .92;
        this.tipRoll = -.48 * side;
      } else if (this.fallStyle === 'tower') {
        this.tipPitch = .31 * ahead;
        this.tipRoll = -.31 * side;
      } else if (this.fallStyle === 'heavy') {
        this.tipPitch = .14 * ahead;
        this.tipRoll = -.14 * side;
      } else if (Math.abs(side) > Math.abs(ahead)) {
        this.tipPitch = 0;
        this.tipRoll = -.43 * Math.sign(side);
      } else {
        this.tipPitch = .43 * Math.sign(ahead);
        this.tipRoll = 0;
      }
    }
  }

  updateFall(dt: number) {
    this.fallAge += dt;
    const t = Math.min(1, this.fallAge / this.form.duration);
    if (t >= 1) return true;
    let pull = 1 - (1 - Math.min(1, t * 2.2)) ** 2;
    let pitch = Math.sin(Math.min(1, t * 1.45) * Math.PI / 2), roll = pitch;
    let sink = t ** 2.15;
    if (this.fallStyle === 'tower') {
      pitch = roll = t * (2 - t);
      sink = (Math.max(0, t - .23) / .77) ** 1.8;
      pull = Math.min(1, t * 1.9) ** 1.35;
    } else if (this.fallStyle === 'train') {
      pitch = Math.sin(Math.min(1, t * 2.65) * Math.PI / 2);
      roll = Math.min(1, Math.max(0, (t - .22) * 1.75));
      sink = t ** 1.64;
    } else if (this.fallStyle === 'theatre') {
      pitch = roll = Math.sin(Math.min(1, t * 1.6) * Math.PI / 2);
      sink = t ** 2.85;
      pull = Math.min(1, t * 1.55);
    } else if (this.fallStyle === 'heavy') {
      pitch = roll = t;
      sink = t * t * (3 - 2 * t);
      pull = Math.min(1, t * 1.33);
    }
    this.x = this.startX + (this.fallX - this.startX) * pull;
    this.z = this.startZ + (this.fallZ - this.startZ) * pull;
    this.pitch = this.startPitch + (this.tipPitch - this.startPitch) * pitch;
    this.roll = this.startRoll + (this.tipRoll - this.startRoll) * roll;
    const endY = -(Math.max(this.form.height, this.form.length) + .9 + this.pivotY * .12);
    this.y = this.startY + (endY - this.startY) * sink;
    return false;
  }
}

function lostEdge(across: number, along: number, halfLength: number, radiusSquared: number) {
  const chordSquared = radiusSquared - across * across;
  if (chordSquared <= 0 || halfLength <= 0) return 0;
  const chord = Math.sqrt(chordSquared);
  return Math.max(0, Math.min(halfLength, along + chord) - Math.max(-halfLength, along - chord)) / (2 * halfLength);
}

function cellIndex(n: number) {
  return clamp(Math.floor(n / CELL) + CELLS / 2, 0, CELLS - 1);
}

function distanceOnSegment(x: number, z: number, ax: number, az: number, dx: number, dz: number, inverse: number) {
  return inverse ? clamp(((x - ax) * dx + (z - az) * dz) * inverse, 0, 1) : 0;
}

export class World {
  readonly targets: Target[];
  private readonly moving: Target[];
  private readonly guideways = new Map<Target, readonly Target[]>();
  private readonly trains = new Map<Target, Target>();
  private readonly grid: Target[][] = Array.from({ length: CELLS * CELLS }, () => []);
  private readonly falling: Target[] = [];
  private readonly leaning: Target[] = [];
  private readonly maxFootprintRadius: number;
  private readonly candidates: Target[] = [];
  private stamp = 0;
  private pausedPhase: Phase = 'ready';
  private lastSwallow = -10;
  x = START_X;
  z = START_Z;
  radius = radiusFor(0);
  mass = 0;
  score = 0;
  count = 0;
  combo = 0;
  time = 0;
  visualTime = 0;
  phase: Phase = 'ready';
  pulse = 0;
  impact = 0;
  lastTarget: Target | null = null;
  lastUnlocked: TargetForm | null = null;
  onCapture?: (target: Target) => void;
  private readonly unlocks: readonly TargetForm[];
  private readonly hintSizes: number[];
  private readonly hintUntil = new Map<number, number>();
  private readonly hintDistances: number[] = [];
  private nextHint = 0;
  private latestHintUntil = 0;
  private journeyMessage = '';
  private journeyMessageUntil = 0;
  private readonly interactions: { spec: MapInteraction; controls: Target[];
    stages: { spec: InteractionStage; target: Target }[]; fired: boolean; held: number; captured: number }[];
  private readonly controls = new Map<Target, { index: number; choice: number }>();
  private readonly barriers: Target[];
  private readonly holdRadiusSquared: number;
  private readonly stages: { spec: InteractionStage; target: Target; at: number;
    origin?: readonly [x: number, y: number, z: number, pitch: number, yaw: number] }[] = [];
  private interactionMessage = '';
  private interactionMessageUntil = 0;

  static fromLayout(spawns: Spawn[], unlocks?: readonly TargetForm[], interactions?: readonly MapInteraction[]) {
    return new World(spawns, unlocks, interactions, MAP_SCALE);
  }

  constructor(spawns: Spawn[], unlocks: readonly TargetForm[] = milestones.map(kind => types[kind]),
    interactions: readonly MapInteraction[] = [], layoutScale = 1) {
    this.unlocks = unlocks;
    this.holdRadiusSquared = (1.15*layoutScale)**2;
    const targets: Target[] = [];
    // Guideways and interaction stages refer to the same authored spawn objects.
    const bySpawn = new Map<Spawn, Target>();
    const fitRoute = (route?: Route): Route | undefined => {
      if (!route || layoutScale === 1) return route;
      const { x, z, length, speed, offset, journey } = route;
      return { ...route, x: x*layoutScale, z: z*layoutScale, length: length*layoutScale,
        speed: speed*layoutScale, offset: offset*layoutScale, journey: journey && {
          ...journey, legs: journey.legs.map(leg => ({
            ...leg, x: leg.x*layoutScale, z: leg.z*layoutScale, length: leg.length*layoutScale,
          })),
        } };
    };
    const bind = (spawn: Spawn) => {
      let target = bySpawn.get(spawn);
      if (!target) {
        const placed = layoutScale === 1 ? spawn :
          { ...spawn, x: spawn.x*layoutScale, z: spawn.z*layoutScale, route: fitRoute(spawn.route) };
        target = new Target(placed,layoutScale);
        bySpawn.set(spawn,target);
        targets.push(target);
      }
      return target;
    };
    spawns.forEach(bind);
    this.interactions = interactions.map((spec,index) => ({ spec, fired: false, held: 0, captured: 0,
      controls: spec.controls.map((spawn,choice) => {
        const target = bind(spawn);
        if (spec.mode !== 'hold') this.controls.set(target,{index,choice});
        return target;
      }),
      stages: spec.stages.map(stage => {
        const target = bind(stage.spawn);
        target.initiallyHidden ||= !!stage.hidden;
        const motion = stage.motion && layoutScale !== 1 ? {
          ...stage.motion, to: [stage.motion.to[0]*layoutScale,stage.motion.to[1]*layoutScale] as const,
        } : stage.motion;
        const route = fitRoute(stage.route);
        const endpoints = [...(target.interactionBounds ?? [])];
        if (motion) endpoints.push(motion.to);
        for (const leg of route?.journey?.legs ?? []) {
          endpoints.push([leg.x,leg.z],[leg.x+leg.dx*leg.length,leg.z+leg.dz*leg.length]);
        }
        if (endpoints.length) target.interactionBounds = endpoints;
        return {spec: { ...stage, motion, route },target};
      }),
    }));
    this.barriers = interactions.flatMap(spec => spec.barriers?.map(bind) ?? []);
    this.targets = targets;
    this.maxFootprintRadius = targets.reduce((radius, target) =>
      target.spawn.decorative ? radius : Math.max(radius, target.footprintRadius), 0);
    this.hintSizes = [...new Set(this.targets.filter(target => !target.spawn.decorative)
      .map(target => target.form.diameter))].sort((a,b) => a-b);
    this.moving = this.targets.filter(target => target.spawn.route);
    const guided = this.moving.filter(target => target.spawn.route?.guideway?.length);
    if (guided.length) {
      for (const train of guided) {
        const sections = train.spawn.route!.guideway!.map(spawn => bySpawn.get(spawn)!);
        this.guideways.set(train, sections);
        for (const section of sections) this.trains.set(section, train);
      }
    }
    this.reset();
  }

  get diameter() { return this.radius * 2; }
  get activeFalls() { return this.falling.length; }
  get fallingTargets(): readonly Target[] { return this.falling; }
  get remaining() { return ROUND_SECONDS - this.time; }
  get nextMilestone() { return this.unlocks.find(form => form.diameter > this.diameter); }
  get journeyNotice() { return this.time < this.journeyMessageUntil ? this.journeyMessage : ''; }
  get interactionNotice() { return this.visualTime < this.interactionMessageUntil ? this.interactionMessage : ''; }
  get interactionHint() {
    if (this.phase !== 'running') return '';
    let closest = 6.2 ** 2;
    let hint = '';
    for (const { spec, controls, fired, held, captured } of this.interactions) {
      if (fired || this.time >= (spec.deadline ?? Infinity)) continue;
      for (const target of controls) {
        if (target.state !== 'standing') continue;
        const distance = (this.x-target.x)**2 + (this.z-target.z)**2;
        if (distance >= closest) continue;
        closest = distance;
        hint = spec.mode === 'hold' && held >= .15 ? `${spec.hint} · ${Math.floor(held/.15)*25}%` :
          spec.mode === 'all' ? `${spec.hint}（${captured}/${controls.length}）` : spec.hint;
      }
    }
    return hint;
  }
  get hintOpacity() { return clamp((this.latestHintUntil - this.visualTime) / .26, 0, 1); }

  collectNewlyEdible(out: Target[], limit: number) {
    const distances = this.hintDistances;
    distances.length = out.length = 0;
    if (this.phase !== 'running' || !limit || this.hintOpacity === 0) return;
    const reach = this.radius + 5.6, maxDistance = reach * reach;
    const minX = cellIndex(this.x-reach), maxX = cellIndex(this.x+reach), maxZ = cellIndex(this.z+reach);
    for (let z = cellIndex(this.z-reach); z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        for (const target of this.grid[x + z * CELLS]) {
          if ((this.hintUntil.get(target.form.diameter) ?? 0) <= this.visualTime || this.occupiedTrack(target)) continue;
          const distance = (target.x-this.x)**2 + (target.z-this.z)**2;
          if (distance > maxDistance || (out.length === limit && distance >= distances[limit-1])) continue;
          let i = out.length < limit ? out.length : limit-1;
          while (i > 0 && distance < distances[i-1]) {
            out[i] = out[i-1];
            distances[i] = distances[i-1];
            i--;
          }
          out[i] = target;
          distances[i] = distance;
        }
      }
    }
  }

  reset(startingSize: 'initial' | 'maximum' = 'initial') {
    this.x = START_X;
    this.z = START_Z;
    this.mass = startingSize === 'maximum' ? MASS_AT_MAX_SIZE : 0;
    this.radius = radiusFor(this.mass);
    this.score = this.count = this.combo = 0;
    this.time = this.visualTime = this.stamp = 0;
    this.lastSwallow = -10;
    this.pulse = this.impact = 0;
    this.lastTarget = this.lastUnlocked = null;
    this.hintUntil.clear();
    this.latestHintUntil = 0;
    this.journeyMessage = '';
    this.journeyMessageUntil = 0;
    this.interactionMessage = '';
    this.interactionMessageUntil = 0;
    this.stages.length = 0;
    for (const interaction of this.interactions) {
      interaction.fired = false;
      interaction.held = interaction.captured = 0;
    }
    this.nextHint = 0;
    while (this.hintSizes[this.nextHint] <= this.diameter) this.nextHint++;
    this.falling.length = this.leaning.length = this.candidates.length = 0;
    this.phase = this.pausedPhase = 'ready';
    for (const bucket of this.grid) bucket.length = 0;
    for (const target of this.targets) {
      target.reset();
      if (!target.scripted) target.moveOnRoute(0);
      this.index(target);
    }
  }

  start() {
    if (this.phase === 'ready') this.phase = 'running';
  }

  pause() {
    if (this.phase === 'running' || this.phase === 'settling' || this.phase === 'ready') {
      this.pausedPhase = this.phase;
      this.phase = 'paused';
    }
  }

  resume() {
    if (this.phase === 'paused') this.phase = this.pausedPhase;
  }

  step(elapsed: number, dx = 0, dz = 0) {
    if (this.phase === 'paused' || this.phase === 'results') return;
    const dt = clamp(elapsed, 0, .05);
    this.visualTime += dt;
    this.pulse *= Math.exp(-4 * dt);
    this.impact *= Math.exp(-7 * dt);
    if (this.pulse < .001) this.pulse = 0;
    if (this.impact < .001) this.impact = 0;
    if (this.phase === 'ready') return;
    if (this.phase === 'running') {
      this.time = Math.min(ROUND_SECONDS, this.time + elapsed);
      if (this.time - this.lastSwallow > 1.5) this.combo = 0;
      if (this.remaining <= 0) {
        this.phase = 'settling';
      } else {
        for (const target of this.moving) {
          if (target.state !== 'standing' || target.scripted) continue;
          const guideway = this.guideways.get(target);
          if (guideway) target.moveOnGuideway(target.spawn.route!, guideway, dt);
          else {
            const journey = target.route?.journey;
            const wasPresent = target.present;
            target.moveOnRoute(journey ? this.time : this.visualTime);
            if (journey?.announcement && !wasPresent && target.present) {
              this.journeyMessage = journey.announcement;
              this.journeyMessageUntil = this.time+2.6;
            }
          }
          this.index(target);
        }
        const lastX = this.x;
        const lastZ = this.z;
        const nextX = clamp(this.x + dx, -LIMIT, LIMIT);
        this.z = this.stopAtBarriers(nextX,clamp(this.z + dz, -LIMIT, LIMIT));
        this.x = nextX;
        if (this.interactions.length) this.stepInteractions(dt);
        this.captureAlong(lastX, lastZ, dt);
      }
    }

    for (let i = this.falling.length - 1; i >= 0; i--) {
      const target = this.falling[i];
      if (!target.updateFall(dt)) continue;
      target.state = 'gone';
      this.falling[i] = this.falling[this.falling.length - 1];
      this.falling.pop();
      this.mass += target.form.mass;
      this.count++;
      this.combo = this.time - this.lastSwallow <= 1.5 ? this.combo + 1 : 1;
      const multiplier = this.combo >= 6 ? 1.5 : this.combo >= 3 ? 1.25 : 1;
      this.score += Math.round(target.form.mass * 10 * multiplier);
      this.lastSwallow = this.time;
      this.lastTarget = target;
      const control = this.controls.get(target);
      if (control && this.phase === 'running') {
        const interaction = this.interactions[control.index];
        if (!interaction.fired && this.time < (interaction.spec.deadline ?? Infinity)) {
          interaction.captured++;
          if (interaction.spec.mode === 'all' && interaction.captured < interaction.controls.length) {
            this.showInteraction(`${interaction.spec.name} ${interaction.captured}/${interaction.controls.length}`);
            this.queueInteraction(control.index,-1);
          } else this.fireInteraction(control.index,control.choice);
        }
      }
      this.onCapture?.(target);
    }
    const goal = radiusFor(this.mass);
    const oldDiameter = this.diameter;
    this.radius += (goal - this.radius) * (1 - Math.exp(-12 * dt));
    if (goal - this.radius < .002) this.radius = goal;
    while (this.hintSizes[this.nextHint] <= this.diameter) {
      const expiry = this.visualTime + HINT_SECONDS;
      this.hintUntil.set(this.hintSizes[this.nextHint++], expiry);
      this.latestHintUntil = expiry;
    }
    for (const form of this.unlocks) {
      if (oldDiameter < form.diameter && this.diameter >= form.diameter) {
        this.lastUnlocked = form;
        this.pulse = 1;
      }
    }
    if (this.phase === 'settling' && !this.falling.length) this.phase = 'results';
  }

  private showInteraction(message: string) {
    this.interactionMessage = message;
    this.interactionMessageUntil = this.visualTime+2.6;
  }

  private stopAtBarriers(nextX: number, nextZ: number) {
    const dz = nextZ - this.z;
    if (!dz || !this.barriers.length) return nextZ;
    const direction = Math.sign(dz);
    const dx = nextX - this.x;
    let stopZ = nextZ;
    for (const panel of this.barriers) {
      if (!panel.present || panel.state !== 'standing') continue;
      const center = (panel.z-this.z)/dz;
      const entry = center - (panel.form.length*.5+.04)/Math.abs(dz);
      if (center < 0 || entry > 1) continue;
      const entryX = this.x + dx*Math.max(0,entry);
      const innerX = this.x + dx*Math.min(1,center);
      const halfWidth = panel.form.width*.5;
      if (Math.min(entryX,innerX) > panel.x+halfWidth || Math.max(entryX,innerX) < panel.x-halfWidth) continue;
      // Keep the parallel movement so a diagonal drag slides along the fence.
      const edge = this.z + dz*Math.max(0,entry);
      stopZ = direction > 0 ? Math.min(stopZ,edge) : Math.max(stopZ,edge);
    }
    return stopZ;
  }

  private queueInteraction(index: number, choice: number) {
    for (const {spec,target} of this.interactions[index].stages) {
      if (choice === -1 ? spec.choice !== -1 : spec.choice === -1 ||
          (spec.choice !== undefined && spec.choice !== choice)) continue;
      this.stages.push({ spec,target,at: this.visualTime+(spec.delay ?? 0) });
    }
  }

  private fireInteraction(index: number, choice: number) {
    const interaction = this.interactions[index];
    interaction.fired = true;
    if (interaction.spec.mode === 'hold') interaction.controls[0].present = false;
    this.showInteraction(interaction.spec.notice);
    this.queueInteraction(index,choice);
  }

  private stepInteractions(dt: number) {
    for (const [index, state] of this.interactions.entries()) {
      if (state.fired || state.spec.mode !== 'hold') continue;
      const {x,z} = state.controls[0];
      state.held = (x-this.x)**2+(z-this.z)**2 <= this.holdRadiusSquared ? state.held+dt : 0;
      if (state.held >= .6-1e-8) this.fireInteraction(index,0);
    }
    for (let i = this.stages.length-1; i >= 0; i--) {
      const action = this.stages[i];
      const age = this.visualTime-action.at;
      if (age < 0) continue;
      if (!this.applyInteractionStage(action,age)) continue;
      this.stages[i] = this.stages[this.stages.length-1];
      this.stages.pop();
    }
  }

  private applyInteractionStage(action: typeof this.stages[number], age: number) {
    const {spec,target} = action;
    if (target.state !== 'standing') return true;
    if (spec.route) {
      target.routeOverride = spec.route;
      return true;
    }
    const motion = spec.motion;
    target.present = true;
    if (!motion) {
      this.index(target);
      return true;
    }
    target.scripted = true;
    const [x,y,z,pitch,yaw] = action.origin ??= [target.x,motion.fromY ?? target.y,target.z,target.pitch,target.yaw];
    const progress = Math.min(1,age/motion.seconds);
    const blend = progress*progress*(3-2*progress);
    const targetX = motion.to[0], targetZ = motion.to[1];
    target.x = x+(targetX-x)*blend;
    target.z = z+(targetZ-z)*blend;
    target.y = y+((motion.toY ?? 0)-y)*blend+Math.sin(progress*Math.PI)*(motion.arc ?? 0);
    target.pitch = pitch+((motion.pitch ?? pitch)-pitch)*blend;
    target.yaw = motion.faceTravel ? Math.atan2(targetX-x,targetZ-z) : yaw+(motion.turn ?? 0)*blend;
    if (progress === 1 && motion.vanish) target.present = false;
    this.index(target);
    return progress === 1;
  }

  private index(target: Target) {
    if (!target.present || target.spawn.decorative) {
      this.remove(target);
      return;
    }
    const cell = cellIndex(target.x) + cellIndex(target.z) * CELLS;
    if (cell === target.cell) return;
    this.remove(target);
    target.cell = cell;
    this.grid[cell].push(target);
  }

  private remove(target: Target) {
    if (target.cell < 0) return;
    const bucket = this.grid[target.cell];
    const index = bucket.indexOf(target);
    bucket[index] = bucket[bucket.length - 1];
    bucket.pop();
    target.cell = -1;
  }

  private occupiedTrack(target: Target) {
    const train = this.trains.get(target);
    return train?.state === 'standing' &&
      Math.hypot(train.x-target.x, train.z-target.z) <= (train.form.length+target.form.length)*.5+.16;
  }

  private captureAlong(ax: number, az: number, dt: number) {
    const dx = this.x - ax;
    const dz = this.z - az;
    const lengthSquared = dx * dx + dz * dz;
    const inverse = lengthSquared ? 1 / lengthSquared : 0;
    const padding = this.radius + this.maxFootprintRadius;
    const minX = cellIndex(Math.min(ax, this.x) - padding);
    const maxX = cellIndex(Math.max(ax, this.x) + padding);
    const minZ = cellIndex(Math.min(az, this.z) - padding);
    const maxZ = cellIndex(Math.max(az, this.z) + padding);
    this.candidates.length = 0;
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        for (const target of this.grid[x + z * CELLS]) this.candidates.push(target);
      }
    }
    const stamp = ++this.stamp;
    const leanAmount = 1 - Math.exp(-22 * dt);
    for (const target of this.candidates) {
      const form = target.form;
      const t = distanceOnSegment(target.x, target.z, ax, az, dx, dz, inverse);
      const holeX = ax + dx * t;
      const holeZ = az + dz * t;
      const relativeX = holeX - target.x, relativeZ = holeZ - target.z;
      const distanceSquared = relativeX * relativeX + relativeZ * relativeZ;
      const reach = this.radius + target.footprintRadius;
      if (distanceSquared > reach * reach) continue;
      // A train can leave an occupied section. It turns back at sections that have already fallen.
      if (this.occupiedTrack(target)) continue;
      const building = form.mass >= 45;
      const centerLimit = this.radius - (building ? Math.max(form.width, form.length) * .31 : 0);
      if (this.diameter >= form.diameter && centerLimit >= 0 && distanceSquared <= centerLimit * centerLimit) {
        const forwardX = Math.sin(target.yaw) * form.length * .33;
        const forwardZ = Math.cos(target.yaw) * form.length * .33;
        const nearSupport = Math.min(Math.hypot(relativeX - forwardX, relativeZ - forwardZ),
          Math.hypot(relativeX + forwardX, relativeZ + forwardZ));
        if (nearSupport <= this.radius) {
          this.remove(target);
          target.startFall(holeX, holeZ, this.radius);
          this.falling.push(target);
          this.impact = Math.max(this.impact, form.mass >= 8 ? 1 : .68);
          continue;
        }
      }
      const wasLeaning = target.hasSupportTilt;
      if (!target.applySupport(relativeX, relativeZ, this.radius, leanAmount) || !target.hasSupportTilt) continue;
      if (!wasLeaning) this.leaning.push(target);
      target.stamp = stamp;
    }
    for (let i = this.leaning.length - 1; i >= 0; i--) {
      const target = this.leaning[i];
      if (target.state === 'standing') {
        if (target.present && target.stamp === stamp) continue;
        target.updateSupport(0, 0, target.present ? leanAmount : 1);
        if (target.hasSupportTilt) continue;
      }
      this.leaning[i] = this.leaning[this.leaning.length - 1];
      this.leaning.pop();
    }
  }
}
